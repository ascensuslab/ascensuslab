"use client";

// The Studio's Image mode — its state and its calls (slice ST3, 2026-10-17; the brief §1). Video's module store
// (useStudio.ts) for the Image built-in: the draft per user and per mode in localStorage (`rs.studio.v1.<user>.image`),
// the characters read once for every mode (useStudio.ensureCharacters), the photo shared with Carousel (photoShare.ts).
//   - the hand-off: /studio?mode=image&photo={source}:{id}[&for=<character>] — the photo resolved as Carousel resolves it
//     (useCarousel.resolvePhoto: History / Trending (a free copy) / Library / Upload); no For → her from a History
//     picture, else the character menu opens. A new hand-off starts a fresh draft (the settings stay).
//   - Prepare: POST /api/studio/prepare { workflow: "builtin:image", … } with the run's id chosen here, the steps read
//     meanwhile (GET ?run=&steps=1); 202 → GET ?run= every 3 s. The answer's prompt (the `final` step's) lands in the
//     editor. The prepared run stays PAUSED until Run / Start over / a new Prepare cancels it.
//   - Run: ONE run of builtin:image with `prompt` = the page's prompt (imageView.imageRunBodyOf); then the paused
//     preparation is cancelled. The stage reads the run view every 3 s (the outputs' `graded` pictures); PG1 (2026-10-19):
//     while the view's gpu step runs, the same tick asks GET /api/swap/status for its row (imageView.gpuRowOf) and keeps
//     the worker's live progress on the run (the card's bar and words — no second timer; the Feed is not on this page).
//   - Reuse: a run's inputs back on the page. Start over: the page emptied (free).
// NOTHING here spends but Prepare (≈ $0.01, Gemini, the app's) and Run (the swap, the app's GPU) — both pressed.

import { useSyncExternalStore } from "react";
import type { CharacterRole } from "@/lib/characters";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { fetchWardrobe } from "@/lib/wardrobe";
import { uploadFile } from "@/lib/uploadClient";
import { cancelRun, runWorkflow } from "@/lib/workflows/client";
import { toast } from "@/components/ui/feedback";
import { openLibrary } from "@/components/library";
import { pickOfAsset, type PrepareAnswer, type Picks, type RolePick } from "@/components/studio/prepareView";
import { readStudioParams, type PhotoSource } from "@/components/studio/studioView";
import { CAROUSEL_COPY, type StudioPhoto } from "@/components/studio/carouselView";
import {
  DEFAULT_IMAGE_SETTINGS, IMAGE_COPY, IMAGE_WORKFLOW, clothingOf, imageDefaultPicks, imagePrepStepsOf, imagePrepareBodyOf, imageReuseOf, imageRunBodyOf,
  gpuRowOf, imageRunFromView, imageSigOf, looseImageSettings, withExtra,
  type Clothing, type Extra, type ImagePrepPhase, type ImagePrepared, type ImageRun, type ImageSettings, type OutfitPick,
} from "@/components/studio/imageView";
import { seedPhoto, sharePhoto, sharedPhotoFor } from "@/components/studio/photoShare";
import { fetchSwapProgress } from "@/lib/useSwapProgress";
import * as St from "@/components/studio/useStudio";
import * as Car from "@/components/studio/useCarousel";
import { OPEN_COPY, imageFromRow, type Opened } from "@/components/studio/fromRow";
import { loadFrom } from "@/components/studio/openFrom";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

// ── the draft ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type ImageDraft = {
  v: 1;
  photo: StudioPhoto | null;
  characterId: string | null;
  picks: Picks;
  clothing: Clothing;
  extras: Extra[];
  task: string;
  prompt: string;
  prepared: ImagePrepared | null;
  prep: ImagePrepPhase;
  settings: ImageSettings;
  /** the run on the stage */
  runId: string | null;
  /** the address hand-off this draft was made from ("<source>:<id>|<for>"; OS1: "from:<id>") */
  handoff: string | null;
  /** OS1: the run this draft was opened from (Open in the Studio) — the status line; null = not opened */
  opened: Opened | null;
};
const emptyDraft = (settings: ImageSettings = DEFAULT_IMAGE_SETTINGS): ImageDraft => ({
  v: 1, photo: null, characterId: null, picks: {}, clothing: { mode: "none", byHand: null }, extras: [], task: "", prompt: "", prepared: null,
  prep: { state: "idle" }, settings: { ...settings }, runId: null, handoff: null, opened: null,
});
type Store = {
  user: string | null;
  draft: ImageDraft;
  photoBusy: boolean;
  photoError: string | null;
  askCharacter: boolean;
  /** the runs started here this visit (the session strip) + the older ones read for the stage */
  session: ImageRun[];
  now: number;
  /** the dry run's price per image, per steps + batch + character */
  rates: Record<string, number | null>;
  /** OS1: the row / run being opened (?from=), and why it could not be */
  opening: string | null;
  openError: string | null;
};
let S: Store = { user: null, draft: emptyDraft(), photoBusy: false, photoError: null, askCharacter: false, session: [], now: Date.now(), rates: {}, opening: null, openError: null };
const subs = new Set<() => void>();
const emit = () => {
  for (const f of subs) f();
};
function set(f: (s: Store) => Store): void {
  S = f(S);
  emit();
}
function setDraft(f: (d: ImageDraft) => ImageDraft): void {
  S = { ...S, draft: f(S.draft) };
  save();
  emit();
}
const keyOf = (user: string) => `rs.studio.v1.${user}.image`;
let saveT: ReturnType<typeof setTimeout> | null = null;
function save(): void {
  if (!S.user) return;
  if (saveT) clearTimeout(saveT);
  const user = S.user;
  saveT = setTimeout(() => {
    try {
      localStorage.setItem(keyOf(user), JSON.stringify(S.draft));
    } catch {
      // private mode / quota: the draft lives for this visit only
    }
  }, 250);
}
function load(user: string): ImageDraft | null {
  try {
    const raw = localStorage.getItem(keyOf(user));
    if (!raw) return null;
    const d = JSON.parse(raw) as ImageDraft;
    if (!d || d.v !== 1) return null;
    // an opened draft keeps the run's exact steps (looseImageSettings clamps to the slider's 40–80)
    const settings = d.opened && typeof d.settings?.steps === "number" ? { ...looseImageSettings(d.settings), steps: Math.round(d.settings.steps) } : looseImageSettings(d.settings);
    return { ...emptyDraft(), ...d, opened: d.opened ?? null, settings, extras: Array.isArray(d.extras) ? d.extras.slice(0, 5) : [] };
  } catch {
    return null;
  }
}

// ── reads ────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function postJson<T>(url: string, body: unknown): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await fetch(url, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: ((await res.json().catch(() => null)) ?? { error: `HTTP ${res.status}` }) as T & { error?: string } };
}
async function getJson<T>(url: string): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await fetch(url, { cache: "no-store" });
  return { status: res.status, body: ((await res.json().catch(() => null)) ?? { error: `HTTP ${res.status}` }) as T & { error?: string } };
}
const readView = (id: string) => getJson<Obj>(`/api/workflows/runs/${encodeURIComponent(id)}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uuid = () => crypto.randomUUID();
const cancelQuietly = (id: string) => void cancelRun(id).catch(() => {});

/** her ★ default outfit (what None sends — the workflow's rule; imageView.clothingOf) */
export function defaultOutfitOf(characterId: string | null): OutfitPick | null {
  const c = St.characterOf(characterId);
  return c?.default_outfit ? { id: c.default_outfit.id, url: c.default_outfit.url, name: displayNameOf(c.default_outfit) } : null;
}
/** what the prepared prompt was written from (a change after Prepare adds the note) */
export function sigOf(d: ImageDraft): string {
  return imageSigOf({ photo: d.photo?.url ?? null, picks: d.picks, clothing: clothingOf(d.clothing, defaultOutfitOf(d.characterId)).sent?.url ?? null, extras: d.extras });
}
/** her pictures per slot, once the characters are known and the slots are empty */
function fillPicks(): void {
  const c = St.characterOf(S.draft.characterId);
  if (!c || Object.keys(S.draft.picks).length) return;
  setDraft((x) => ({ ...x, picks: imageDefaultPicks(c) }));
}

// ── the photo ────────────────────────────────────────────────────────────────────────────────────────────────────────
export function takePhoto(p: StudioPhoto, o: { shared?: boolean } = {}): void {
  set((s) => ({ ...s, photoBusy: false, photoError: null }));
  setDraft((x) => ({ ...x, photo: p, runId: runningOnStage() ? x.runId : null }));
  if (!o.shared) sharePhoto("image", p, S.draft.characterId ?? p.characterId ?? null);
}
async function bringPhoto(source: PhotoSource, rawId: string, why: string): Promise<void> {
  set((s) => ({ ...s, photoBusy: true, photoError: null }));
  try {
    const photo = await Car.resolvePhoto(source, rawId);
    if (S.draft.handoff !== why) return;
    takePhoto(photo);
    if (!S.draft.characterId && photo.characterId && St.characterOf(photo.characterId)) chooseCharacter(photo.characterId);
    if (!S.draft.characterId && !photo.characterId) set((s) => ({ ...s, askCharacter: true }));
  } catch (e) {
    if (S.draft.handoff !== why) return;
    set((s) => ({ ...s, photoBusy: false, photoError: e instanceof Error ? e.message : String(e) }));
  }
}
export function uploadPhoto(file: File): void {
  if (!file.type.startsWith("image/")) return toast({ kind: "err", title: "Not added", detail: `${file.name}: a photo is a picture file` });
  set((s) => ({ ...s, photoBusy: true, photoError: null }));
  uploadFile(file)
    .then((url) => takePhoto({ url, source: "upload", id: null, title: file.name }))
    .catch((e: unknown) => set((s) => ({ ...s, photoBusy: false, photoError: e instanceof Error ? e.message : String(e) })));
}
export async function takeTrending(postId: string, index: number): Promise<void> {
  set((s) => ({ ...s, photoBusy: true, photoError: null }));
  try {
    takePhoto(await Car.resolvePhoto("trending", `${postId}#${index + 1}`));
  } catch (e) {
    set((s) => ({ ...s, photoBusy: false, photoError: e instanceof Error ? e.message : String(e) }));
  }
}

// ── the hand-off ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function begin(user: string, search: string): void {
  if (S.user !== user) {
    const d = load(user);
    S = { ...S, user, draft: d ?? emptyDraft() };
  }
  St.ensureCharacters();
  const p = readStudioParams(search);
  // OS1: ?from=<row | run> — the draft built from what the row sent (nothing prepared, nothing spent)
  const fromKey = p.from ? `from:${p.from}` : null;
  if (fromKey && fromKey !== S.draft.handoff) {
    const old = S.draft.prepared;
    if (old && !old.cancelled) cancelQuietly(old.runId);
    setDraft((x) => ({ ...emptyDraft(x.settings), handoff: fromKey }));
    set((s) => ({ ...s, askCharacter: false, opening: p.from!, openError: null }));
    void openFrom(p.from!, fromKey);
  }
  const key = !fromKey && p.photo ? `${p.photo.source}:${p.photo.id}|${p.for ?? ""}` : null;
  if (fromKey) emit();
  else if (key && key !== S.draft.handoff) {
    const old = S.draft.prepared;
    if (old && !old.cancelled) cancelQuietly(old.runId);
    setDraft((x) => ({ ...emptyDraft(x.settings), characterId: p.for, handoff: key }));
    set((s) => ({ ...s, askCharacter: false }));
    void bringPhoto(p.photo!.source, p.photo!.id, key);
    fillPicks();
  } else if (!p.photo && p.for && p.for !== S.draft.characterId) {
    chooseCharacter(p.for);
  } else emit();
  // no photo in the address: Carousel's newer photo comes along (switching keeps the photo) — not into an opened draft
  const shared = !p.photo && !fromKey && !S.draft.opened ? sharedPhotoFor("image", S.draft.photo?.url ?? null) : null;
  if (shared) {
    takePhoto(shared.photo, { shared: true });
    if (!S.draft.characterId && shared.characterId) chooseCharacter(shared.characterId);
  } else seedPhoto("image", S.draft.photo, S.draft.characterId);
  fillPicks();
  const prep = S.draft.prep;
  if (prep.state === "preparing") void follow(prep.runId);
  for (const r of S.session) if (r.status === "running") watch(r.runId);
  if (S.draft.runId && !S.session.some((r) => r.runId === S.draft.runId)) void adopt(S.draft.runId);
}
/** the characters landed (useStudio reads them once): fill the slots of a draft that names her */
export const charactersLanded = (): void => fillPicks();

/** OS1: the row (its run view when it has one) → the draft, exactly as sent (fromRow.imageFromRow); the clothing's name
 *  from the wardrobe by its URL (the picture stays the row's) */
async function openFrom(id: string, why: string): Promise<void> {
  const [got, cs] = await Promise.all([loadFrom(id), St.charactersReady()]);
  if (S.draft.handoff !== why) return;
  const r = "error" in got ? got : got.row ? imageFromRow(got.row, cs.find((c) => c.id === got.row!.character_id) ?? null) : { error: OPEN_COPY.wrongMode("Carousel") };
  if ("error" in r) {
    set((s) => ({ ...s, opening: null, openError: r.error }));
    return;
  }
  set((s) => ({ ...s, opening: null, openError: null }));
  setDraft((x) => ({
    ...x, photo: r.photo, characterId: r.characterId, picks: r.picks, clothing: r.clothing, extras: r.extras, task: r.task, prompt: r.prompt, settings: r.settings,
    prepared: null, prep: { state: "idle" }, runId: null, opened: r.opened,
  }));
  const url = r.clothing.byHand?.url;
  if (url) {
    const item = (await fetchWardrobe().catch(() => [])).find((w) => w.url === url);
    if (item) setDraft((x) => (x.clothing.byHand?.url === url ? { ...x, clothing: { ...x.clothing, byHand: { ...x.clothing.byHand, name: displayNameOf(item) } } } : x));
  }
}

// ── the inputs ───────────────────────────────────────────────────────────────────────────────────────────────────────
export function chooseCharacter(id: string): void {
  const c = St.characterOf(id);
  setDraft((x) => ({ ...x, characterId: id, picks: c ? imageDefaultPicks(c) : {}, clothing: { mode: "none", byHand: null } }));
  set((s) => ({ ...s, askCharacter: false }));
}
export const closeAskCharacter = () => set((s) => ({ ...s, askCharacter: false }));
export function pickPicture(role: CharacterRole, pick: RolePick): void {
  setDraft((x) => ({ ...x, picks: { ...x.picks, [role]: pick } }));
}
export function pickAssetFor(role: CharacterRole, assetId: string): void {
  const a = St.characterOf(S.draft.characterId)?.assets?.[role]?.find((x) => x.id === assetId);
  if (a) pickPicture(role, pickOfAsset(a, "picked"));
}
export function pictureFromLibrary(role: CharacterRole): void {
  const c = St.characterOf(S.draft.characterId);
  openLibrary({
    for: `${c?.name ?? ""} · ${IMAGE_COPY.roles[role]}`.replace(/^ · /, ""),
    current: S.draft.picks[role]?.url ?? null,
    none: false,
    onPick: (item) => item && pickPicture(role, { url: item.url, assetId: null, name: displayNameOf(item), forUse: "any", star: false, rule: "picked" }),
  });
}
export function pictureUpload(role: CharacterRole, file: File): void {
  uploadFile(file)
    .then((url) => pickPicture(role, { url, assetId: null, name: file.name, forUse: "any", star: false, rule: "picked" }))
    .catch((e: unknown) => toast({ kind: "err", title: "Not added", detail: `${file.name}: ${e instanceof Error ? e.message : String(e)}` }));
}
/** Clothing: Pick… opens the wardrobe (her outfits); None = no outfit picture sent */
export function setClothingMode(mode: Clothing["mode"]): void {
  setDraft((x) => ({ ...x, clothing: { ...x.clothing, mode } }));
  if (mode === "pick" && !S.draft.clothing.byHand) openOutfits();
}
export function openOutfits(): void {
  const c = St.characterOf(S.draft.characterId);
  openLibrary({
    for: c?.name ?? IMAGE_COPY.clothing,
    folder: "outfits",
    current: S.draft.clothing.byHand?.id ?? null,
    onPick: (item) =>
      setDraft((x) => ({ ...x, clothing: item ? { mode: "pick", byHand: { id: item.id, url: item.url, name: displayNameOf(item) } } : { mode: "none", byHand: null } })),
  });
}
export function extraFromLibrary(): void {
  openLibrary({
    for: IMAGE_COPY.extras,
    folder: "props",
    current: null,
    none: false,
    onPick: (item) => item && setDraft((x) => ({ ...x, extras: withExtra(x.extras, { url: item.url, name: displayNameOf(item) }) })),
  });
}
export function extraUpload(file: File): void {
  if (!file.type.startsWith("image/")) return toast({ kind: "err", title: "Not added", detail: `${file.name}: an extra is a picture file` });
  uploadFile(file)
    .then((url) => setDraft((x) => ({ ...x, extras: withExtra(x.extras, { url, name: file.name }) })))
    .catch((e: unknown) => toast({ kind: "err", title: "Not added", detail: `${file.name}: ${e instanceof Error ? e.message : String(e)}` }));
}
export const removeExtra = (i: number) => setDraft((x) => ({ ...x, extras: x.extras.filter((_, k) => k !== i) }));
export const setTask = (task: string) => setDraft((x) => ({ ...x, task: task.slice(0, 2000) }));
export const setPrompt = (prompt: string) => setDraft((x) => ({ ...x, prompt }));
export const revert = () => setDraft((x) => (x.prepared ? { ...x, prompt: x.prepared.text } : x));
export function setSetting<K extends keyof ImageSettings>(key: K, value: ImageSettings[K]): void {
  setDraft((x) => ({ ...x, settings: { ...x.settings, [key]: value } }));
}
export const setRate = (key: string, rate: number | null) => set((s) => ({ ...s, rates: { ...s.rates, [key]: rate } }));

// ── Prepare ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const POLL_MS = 3_000;
const STEPS_MS = 2_000;
let stepsTimer: ReturnType<typeof setInterval> | null = null;
function pollSteps(runId: string): void {
  if (stepsTimer) clearInterval(stepsTimer);
  stepsTimer = setInterval(async () => {
    const p = S.draft.prep;
    if (p.state !== "preparing" || p.runId !== runId) {
      if (stepsTimer) clearInterval(stepsTimer);
      return;
    }
    const v = await getJson<{ steps?: { key: string; title: string; status: string }[] }>(`/api/studio/prepare?run=${encodeURIComponent(runId)}&steps=1`).catch(() => null);
    if (!v || v.status !== 200 || !Array.isArray(v.body.steps) || !v.body.steps.length) return;
    const steps = v.body.steps;
    setDraft((x) => (x.prep.state === "preparing" && x.prep.runId === runId ? { ...x, prep: { ...x.prep, steps: imagePrepStepsOf(steps) } } : x));
  }, STEPS_MS);
}
function landPrepared(a: PrepareAnswer, sig: string): void {
  const text = typeof a.inputs.prompt === "string" ? a.inputs.prompt : "";
  setDraft((x) => ({ ...x, prompt: text, prep: { state: "idle" }, prepared: { runId: a.run_id, text, cost: a.prepared.cost_usd, notes: a.notes, sig } }));
}
const failPrepare = (runId: string | null, words: string) => setDraft((x) => ({ ...x, prep: { state: "failed", words, runId } }));
async function follow(runId: string): Promise<void> {
  pollSteps(runId);
  for (let n = 0; n < 60; n++) {
    const p = S.draft.prep;
    if (p.state !== "preparing" || p.runId !== runId) return;
    const r = await getJson<PrepareAnswer & { status: string }>(`/api/studio/prepare?run=${encodeURIComponent(runId)}`).catch(() => null);
    if (r && r.status === 200 && r.body.inputs) return landPrepared(r.body, sigOf(S.draft));
    if (r && r.status !== 202 && r.status !== 200) return failPrepare(runId, r.body.error ?? `HTTP ${r.status}`);
    await sleep(POLL_MS);
  }
}
export function prepare(): void {
  const d = S.draft;
  if (!d.photo || !d.characterId || d.prep.state === "preparing" || runningNow() || S.photoBusy) return;
  const id = uuid();
  const sig = sigOf(d);
  if (d.prepared && !d.prepared.cancelled) cancelQuietly(d.prepared.runId);
  setDraft((x) => ({ ...x, prep: { state: "preparing", runId: id, steps: imagePrepStepsOf(null) }, prepared: x.prepared ? { ...x.prepared, cancelled: true } : null, opened: null }));
  pollSteps(id);
  const body = imagePrepareBodyOf({
    photo: d.photo.url, characterId: d.characterId, picks: d.picks, outfitId: clothingOf(d.clothing, null).outfitId, extras: d.extras, task: d.task, id,
  });
  void (async () => {
    try {
      const r = await postJson<PrepareAnswer & { status: string; pending?: boolean }>("/api/studio/prepare", body);
      if (r.status === 200 && r.body.inputs) return landPrepared(r.body, sig);
      if (r.status === 202) return void follow(id);
      failPrepare((r.body as { run_id?: string }).run_id ?? null, r.body.error ?? `HTTP ${r.status}`);
    } catch (e) {
      failPrepare(null, e instanceof Error ? e.message : String(e));
    }
  })();
}

// ── Run ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const runningNow = () => S.session.some((r) => r.status === "running" && r.runId === S.draft.runId);
function runningOnStage(): boolean {
  return runningNow();
}
const watchers = new Map<string, ReturnType<typeof setInterval>>();
function patchRun(id: string, p: Partial<ImageRun>): void {
  set((s) => ({ ...s, session: s.session.map((r) => (r.runId === id ? { ...r, ...p } : r)) }));
}
function watch(id: string): void {
  if (watchers.has(id)) return;
  let busy = false; // one tick at a time (the status call can take a few seconds)
  const t = setInterval(async () => {
    const r = S.session.find((x) => x.runId === id);
    if (!r || r.status !== "running") {
      clearInterval(t);
      watchers.delete(id);
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const v = await readView(id).catch(() => null);
      if (!v || v.status !== 200) return;
      const next = imageRunFromView(v.body);
      patchRun(id, next);
      // the swap's live progress (PG1): the running gpu step's row, from the status route (which also refreshes it)
      const gid = next.status === "running" ? gpuRowOf(v.body) : null;
      if (!gid) return;
      const live = await fetchSwapProgress([gid]);
      const row = live?.[gid.toLowerCase()];
      if (row && (row.status === "pending" || row.status === "processing") && S.session.find((x) => x.runId === id)?.status === "running") patchRun(id, { progress: row.progress });
    } finally {
      busy = false;
    }
  }, POLL_MS);
  watchers.set(id, t);
}
async function adopt(id: string): Promise<void> {
  const v = await readView(id).catch(() => null);
  if (!v || v.status !== 200) return;
  const b = v.body;
  const inputs = isObj(b.inputs) ? b.inputs : {};
  const run: ImageRun = {
    runId: id, status: "running", startedAt: Date.parse(String(b.createdAt ?? "")) || Date.now(), images: [], error: null,
    characterName: St.characterOf(typeof inputs.characterId === "string" ? inputs.characterId : null)?.name ?? "",
    steps: typeof inputs.steps === "number" ? inputs.steps : 80, batch: typeof inputs.batch === "number" ? inputs.batch : 1, usd: 0,
    photo: typeof inputs.photo === "string" ? inputs.photo : null,
  };
  set((s) => (s.session.some((r) => r.runId === id) ? s : { ...s, session: [...s.session, { ...run, ...imageRunFromView(b) } as ImageRun] }));
  if (S.session.find((r) => r.runId === id)?.status === "running") watch(id);
}
export async function run(price: { usd: number }): Promise<void> {
  const d = S.draft;
  const c = St.characterOf(d.characterId);
  if (!d.photo || !c || !d.prompt.trim() || runningNow() || d.prep.state === "preparing") return;
  const id = uuid();
  const st = d.settings;
  const local: ImageRun = { runId: id, status: "running", startedAt: Date.now(), images: [], error: null, characterName: c.name, steps: st.steps, batch: st.batch, usd: price.usd, photo: d.photo.url };
  set((s) => ({ ...s, session: [local, ...s.session] }));
  setDraft((x) => ({ ...x, runId: id }));
  try {
    const { ref, body } = imageRunBodyOf(
      { photo: d.photo.url, characterId: c.id, picks: d.picks, outfitId: clothingOf(d.clothing, null).outfitId, extras: d.extras, task: d.task, prompt: d.prompt, settings: st },
      id,
    );
    await runWorkflow(ref, body);
  } catch (e) {
    set((s) => ({ ...s, session: s.session.filter((r) => r.runId !== id) }));
    setDraft((x) => ({ ...x, runId: x.runId === id ? null : x.runId }));
    toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    return;
  }
  const p = S.draft.prepared;
  if (p && !p.cancelled) {
    cancelQuietly(p.runId);
    setDraft((x) => (x.prepared ? { ...x, prepared: { ...x.prepared, cancelled: true } } : x));
  }
  watch(id);
}
export const showRun = (id: string) => setDraft((x) => ({ ...x, runId: id }));

// ── Reuse, Start over ────────────────────────────────────────────────────────────────────────────────────────────────
export async function reuse(id: string): Promise<void> {
  const v = await readView(id).catch(() => null);
  if (!v || v.status !== 200) return toast({ kind: "err", title: "Not reused", detail: v?.body.error ?? "the run could not be read" });
  const r = imageReuseOf(v.body);
  const c = St.characterOf(r.characterId);
  const picks: Picks = {};
  for (const role of ["face", "body", "expressions"] as const) {
    const ref = r.refs[role];
    if (!ref) continue;
    const a = c?.assets?.[role]?.find((x) => x.id === ref || x.url === ref);
    picks[role] = a ? pickOfAsset(a, "picked") : { url: ref, assetId: null, name: null, forUse: "any", star: false, rule: "picked" };
  }
  let outfit = r.outfit;
  if (outfit && !outfit.url) {
    const item = (await fetchWardrobe().catch(() => [])).find((x) => x.id === outfit!.id);
    if (item) outfit = { id: item.id, url: item.url, name: displayNameOf(item) };
  }
  const old = S.draft.prepared;
  if (old && !old.cancelled) cancelQuietly(old.runId);
  setDraft((x) => ({
    ...x,
    photo: r.photo ? (x.photo?.url === r.photo ? x.photo : { url: r.photo, source: "history", id: null, title: c?.name ?? CAROUSEL_COPY.aPicture, runId: id, characterId: r.characterId }) : x.photo,
    characterId: r.characterId,
    picks: Object.keys(picks).length ? picks : c ? imageDefaultPicks(c) : {},
    clothing: outfit ? { mode: "pick", byHand: outfit } : { mode: "none", byHand: null },
    extras: r.extras,
    task: r.task,
    prompt: r.prompt,
    prepared: null,
    prep: { state: "idle" },
    settings: r.settings,
    handoff: null,
    opened: null,
  }));
}
export function startOver(): void {
  const p = S.draft.prepared;
  if (p && !p.cancelled) cancelQuietly(p.runId);
  const prep = S.draft.prep;
  if (prep.state === "preparing") cancelQuietly(prep.runId);
  setDraft((x) => emptyDraft(x.settings));
  set((s) => ({ ...s, photoBusy: false, photoError: null, askCharacter: false, opening: null, openError: null }));
}

// ── the hook ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const read = () => S;
export function useImageStore(): Store {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    read,
    read,
  );
}
/** a clock for the running card (one tick a second while a run on the stage works) */
export function tick(): void {
  set((s) => ({ ...s, now: Date.now() }));
}
/** the goldens' door (scripts/studio-ui-golden.mts renders the panes from a given state; nothing else calls it) */
export const imageTestHooks = {
  get: (): Store => S,
  set: (f: (s: Store) => Store): void => set(f),
  empty: emptyDraft,
};
export type ImageStore = Store;
export { IMAGE_WORKFLOW };
