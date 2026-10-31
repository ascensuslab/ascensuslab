"use client";

// The Studio's Carousel mode — its state and its calls (slice ST2, 2026-10-17; CHANGES §7, §9; the brief §1). A module
// store like Video's (useStudio.ts — it survives a navigation inside the app: the session strip is "this visit"), the
// draft saved per user and per mode in localStorage (`rs.studio.v1.<user>.carousel` — CHANGES §12.5). The characters
// are Video's list (useStudio.ensureCharacters — one read for both modes).
//   - the hand-off: /studio/carousel?photo={source}:{id}[&for=<character>] — History "<row id>[#n]" (the row read
//     under RLS: its n-th picture, its run, her), Trending "<post id>[#n]" (POST /api/trending/copy: the post's picture
//     onto our storage — free; the first one when no n), Library "<item id>" (the wardrobe list), Upload "<own-storage
//     URL>". A new hand-off starts a fresh photo (the plan stays: it is a preference); no For → her from a History
//     picture, else the picker opens.
//   - Run: ONE run of builtin:carousel { photo, characterId, faceAssetId, plan } (carouselView.carouselRunBodyOf); the
//     stage follows the run view every 3 s (the read, the plan step's slides + poses, the edit map's items).
//   - Retry (a declined slide): ONE model run of Nano Banana 2 with the plan step's prompt + pictures for that slide
//     (POST /api/models/run — carouselView.retryBodyOf); its row is read every 4 s (RLS) until it lands; the slot fills.
//   - Reuse: a run's inputs back on the page (photo, character, face, plan). Start over: the page emptied (free).
// NOTHING here spends but Run and Retry (pressed); the dry run for the price is free.

import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS, rowToJob, workflowRunOf, type GenRow } from "@/lib/jobs";
import { fetchWardrobe } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { uploadFile } from "@/lib/uploadClient";
import { isOwnStorageUrl } from "@/lib/media";
import { runWorkflow } from "@/lib/workflows/client";
import { readPlan, type CarouselPlan } from "@/lib/carousel/types";
import { toast } from "@/components/ui/feedback";
import { readStudioParams, type PhotoSource } from "@/components/studio/studioView";
import {
  CAROUSEL_COPY, DEFAULT_PLAN_STATE, canRetry, carouselRunBodyOf, carouselRunOf, copyPlanState, faceIdOf, handleOfCopyName, loosePlanState, planOf,
  planStateOf, retryBodyOf, splitPick, stepPlan, togglePlan, type PlanState, type Retry, type StudioPhoto,
} from "@/components/studio/carouselView";
import * as St from "@/components/studio/useStudio";
import { seedPhoto, sharePhoto, sharedPhotoFor } from "@/components/studio/photoShare";
import { carouselFromRow, type Opened } from "@/components/studio/fromRow";
import { loadFrom } from "@/components/studio/openFrom";
import type { CarouselStyle } from "@/lib/carousel/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

// ── the draft ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type CarouselDraft = {
  v: 1;
  photo: StudioPhoto | null;
  characterId: string | null;
  /** the chosen face (an ASSET id); null = her ★ default */
  faceAssetId: string | null;
  plan: PlanState;
  /** the run on the stage */
  runId: string | null;
  /** the slides retried by hand, per run, per slide index */
  retries: Record<string, Record<string, Retry>>;
  /** the address hand-off this draft was made from ("<source>:<id>|<for>"; OS1: "from:<id>") */
  handoff: string | null;
  /** OS1: the run this draft was opened from (Open in the Studio) — its line over the tiles; null = not opened */
  opened: Opened | null;
};
const emptyDraft = (plan: PlanState = DEFAULT_PLAN_STATE): CarouselDraft => ({
  v: 1, photo: null, characterId: null, faceAssetId: null, plan: copyPlanState(plan), runId: null, retries: {}, handoff: null, opened: null,
});
/** what the page sent for a run (the stage draws it until the run view answers) */
export type Sent = { photo: string | null; characterId: string | null; faceAssetId: string | null; plan: CarouselPlan | null };
export type RunRec = { startedAt: number; view: Obj | null; sent: Sent | null; inSession: boolean; characterName: string };
type Store = {
  user: string | null;
  draft: CarouselDraft;
  photoBusy: boolean;
  photoError: string | null;
  askCharacter: boolean;
  /** the runs this visit knows: started here (the session strip) or read for the stage */
  runs: Record<string, RunRec>;
  /** the dry run's per-slide rate (plan JSON + character → $) */
  rates: Record<string, number | null>;
  /** QP1: the dry run's slide price for that key was quoted on the user's key */
  quotedRates: Record<string, boolean>;
  /** OS1: the row / run being opened (?from=), and why it could not be */
  opening: string | null;
  openError: string | null;
};
let S: Store = { user: null, draft: emptyDraft(), photoBusy: false, photoError: null, askCharacter: false, runs: {}, rates: {}, quotedRates: {}, opening: null, openError: null };
const subs = new Set<() => void>();
const emit = () => {
  for (const f of subs) f();
};
function set(f: (s: Store) => Store): void {
  S = f(S);
  emit();
}
function setDraft(f: (d: CarouselDraft) => CarouselDraft): void {
  S = { ...S, draft: f(S.draft) };
  save();
  emit();
}

const keyOf = (user: string) => `rs.studio.v1.${user}.carousel`;
let saveT: ReturnType<typeof setTimeout> | null = null;
function save(): void {
  if (!S.user) return;
  if (saveT) clearTimeout(saveT);
  const user = S.user;
  saveT = setTimeout(() => {
    try {
      // round 11 (SR1): `savedAt` (ms) — the front door's Continue row says when ("12 min ago") and orders the drafts by it
      localStorage.setItem(keyOf(user), JSON.stringify({ ...S.draft, savedAt: Date.now() }));
    } catch {
      // private mode / quota: the draft lives for this visit only
    }
  }, 250);
}
function load(user: string): CarouselDraft | null {
  try {
    const raw = localStorage.getItem(keyOf(user));
    if (!raw) return null;
    const d = JSON.parse(raw) as CarouselDraft;
    if (!d || d.v !== 1) return null;
    return { ...emptyDraft(), ...d, opened: d.opened ?? null, plan: loosePlanState(d.plan), retries: isObj(d.retries) ? d.retries : {} };
  } catch {
    return null;
  }
}

// ── reads ────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function postJson<T>(url: string, body: unknown): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await fetch(url, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: ((await res.json().catch(() => null)) ?? { error: `HTTP ${res.status}` }) as T & { error?: string } };
}
async function readView(id: string): Promise<Obj | null> {
  const res = await fetch(`/api/workflows/runs/${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
  if (!res || res.status !== 200) return null;
  const b = (await res.json().catch(() => null)) as Obj | null;
  return isObj(b) ? b : null;
}
const uuid = () => crypto.randomUUID();
const isVideoUrl = (u: string) => /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u);

/** a generations row's pictures (the mirrored outputs; videos left out) */
function picturesOf(row: GenRow): string[] {
  const j = rowToJob(row);
  return (j.images ?? []).filter((u) => typeof u === "string" && !!u && !isVideoUrl(u));
}

// ── the photo ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** "<source>:<id>" from the address → our stored picture */
async function bringPhoto(source: PhotoSource, rawId: string, why: string): Promise<void> {
  set((s) => ({ ...s, photoBusy: true, photoError: null }));
  try {
    const photo = await resolvePhoto(source, rawId);
    if (S.draft.handoff !== why) return; // a newer hand-off took over
    set((s) => ({ ...s, photoBusy: false }));
    takePhoto(photo, { keepRun: false });
    // no For character: her own, when the picture is of one of hers (History)
    if (!S.draft.characterId && photo.characterId && St.characterOf(photo.characterId)) chooseCharacter(photo.characterId);
    if (!S.draft.characterId && !photo.characterId) set((s) => ({ ...s, askCharacter: true }));
  } catch (e) {
    if (S.draft.handoff !== why) return;
    set((s) => ({ ...s, photoBusy: false, photoError: e instanceof Error ? e.message : String(e) }));
  }
}
export async function resolvePhoto(source: PhotoSource, rawId: string): Promise<StudioPhoto> {
  if (source === "history") {
    const { id, n } = splitPick(rawId);
    const { data, error } = await createClient().from("generations").select(ROW_COLUMNS).eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("no picture with that id in your History");
    const row = data as unknown as GenRow;
    const pics = picturesOf(row);
    const url = pics[n - 1] ?? pics[0];
    if (!url) throw new Error("that History row holds no picture");
    const who = St.characterOf(row.character_id ?? null);
    return { url, source, id: `${id}#${n}`, title: who?.name ?? CAROUSEL_COPY.aPicture, runId: workflowRunOf(row.params)?.id ?? row.id, characterId: row.character_id ?? null };
  }
  if (source === "trending") {
    const { id, n } = splitPick(rawId);
    const r = await postJson<{ files?: { url: string; kind: string; name: string }[] }>("/api/trending/copy", { id, media: [n - 1] });
    const f = r.status === 200 ? r.body.files?.[0] : undefined;
    if (!f) throw new Error(r.body.error ?? `HTTP ${r.status}`);
    if (f.kind !== "image") throw new Error(CAROUSEL_COPY.firstIsVideo);
    const handle = handleOfCopyName(f.name ?? "");
    return { url: f.url, source, id: `${id}#${n}`, title: handle, handle, n };
  }
  if (source === "library") {
    const item = (await fetchWardrobe()).find((x) => x.id === rawId);
    if (!item) throw new Error("no such picture in your Library");
    return { url: item.url, source, id: item.id, title: displayNameOf(item) };
  }
  let url = rawId;
  try {
    url = decodeURIComponent(rawId);
  } catch {
    // as given
  }
  if (!isOwnStorageUrl(url)) throw new Error("an upload is one of your own files");
  return { url, source: "upload", id: null, title: (url.split("/").pop() ?? "").split("?")[0] };
}
/** a photo on the page (the picker, the hand-off): the stage goes back to the slots (the run stays in the strip); the
 *  Image mode opens with it too (photoShare — ST3) */
export function takePhoto(p: StudioPhoto, o: { keepRun?: boolean; shared?: boolean } = {}): void {
  set((s) => ({ ...s, photoBusy: false, photoError: null }));
  setDraft((x) => ({ ...x, photo: p, runId: o.keepRun ? x.runId : runningOnStage() ? x.runId : null }));
  if (!o.shared) sharePhoto("carousel", p, S.draft.characterId ?? p.characterId ?? null);
}
export function uploadPhoto(file: File): void {
  if (!file.type.startsWith("image/")) return toast({ kind: "err", title: "Not added", detail: `${file.name}: a photo is a picture file` });
  set((s) => ({ ...s, photoBusy: true, photoError: null }));
  uploadFile(file)
    .then((url) => takePhoto({ url, source: "upload", id: null, title: file.name }))
    .catch((e: unknown) => set((s) => ({ ...s, photoBusy: false, photoError: e instanceof Error ? e.message : String(e) })));
}
/** the picker's Trending tab: one picture of a post onto our storage */
export async function takeTrending(postId: string, index: number): Promise<void> {
  set((s) => ({ ...s, photoBusy: true, photoError: null }));
  try {
    takePhoto(await resolvePhoto("trending", `${postId}#${index + 1}`));
  } catch (e) {
    set((s) => ({ ...s, photoBusy: false, photoError: e instanceof Error ? e.message : String(e) }));
  }
}

// ── the hand-off (once per new photo / character in the address) ───────────────────────────────────────────────────
export function begin(user: string, search: string): void {
  if (S.user !== user) {
    const d = load(user);
    S = { ...S, user, draft: d ?? emptyDraft() };
  }
  St.ensureCharacters();
  const p = readStudioParams(search);
  // OS1: ?from=<slide row | carousel run> — the photo, the plan and her face (the slides are made again, not the poses)
  const fromKey = p.from ? `from:${p.from}` : null;
  const key = !fromKey && p.photo ? `${p.photo.source}:${p.photo.id}|${p.for ?? ""}` : null;
  if (fromKey) {
    if (fromKey !== S.draft.handoff) {
      setDraft((x) => ({ ...emptyDraft(x.plan), handoff: fromKey }));
      set((s) => ({ ...s, askCharacter: false, photoBusy: false, photoError: null, opening: p.from!, openError: null }));
      void openFrom(p.from!, fromKey);
    } else emit();
  } else if (key && key !== S.draft.handoff) {
    setDraft((x) => ({ ...emptyDraft(x.plan), characterId: p.for, handoff: key }));
    set((s) => ({ ...s, askCharacter: false }));
    void bringPhoto(p.photo!.source, p.photo!.id, key);
  } else if (!p.photo && p.for && p.for !== S.draft.characterId) {
    chooseCharacter(p.for);
  } else emit();
  // no photo in the address: the Image mode's newer photo comes along (ST3 — switching keeps the photo) — not into an
  // opened draft
  const shared = !p.photo && !fromKey && !S.draft.opened ? sharedPhotoFor("carousel", S.draft.photo?.url ?? null) : null;
  if (shared) {
    takePhoto(shared.photo, { shared: true });
    if (!S.draft.characterId && shared.characterId) chooseCharacter(shared.characterId);
  } else seedPhoto("carousel", S.draft.photo, S.draft.characterId);
  for (const [id, r] of Object.entries(S.runs)) if (r.inSession && !terminal(r.view)) watch(id);
  if (S.draft.runId && !S.runs[S.draft.runId]) void adopt(S.draft.runId);
  for (const [runId, per] of Object.entries(S.draft.retries)) for (const [i, r] of Object.entries(per)) if (r.status === "running") watchRetry(runId, i, r.generationId);
}

/** OS1: a slide row / a carousel run → the photo, the plan, her face (fromRow.carouselFromRow) */
async function openFrom(id: string, why: string): Promise<void> {
  const [got, cs] = await Promise.all([loadFrom(id), St.charactersReady()]);
  if (S.draft.handoff !== why) return;
  const cid = "error" in got ? null : got.row?.character_id ?? (isObj(got.view?.inputs) ? String((got.view!.inputs as Obj).characterId ?? "") : "");
  const r = "error" in got ? got : carouselFromRow(got.row, got.view, cs.find((c) => c.id === cid) ?? null);
  if ("error" in r) {
    set((s) => ({ ...s, opening: null, openError: r.error }));
    return;
  }
  set((s) => ({ ...s, opening: null, openError: null }));
  setDraft((x) => ({ ...x, photo: r.photo, characterId: r.characterId, faceAssetId: r.faceAssetId, plan: r.plan, runId: null, opened: r.opened }));
}

// ── the inputs ───────────────────────────────────────────────────────────────────────────────────────────────────────
export function chooseCharacter(id: string): void {
  setDraft((x) => ({ ...x, characterId: id, faceAssetId: null, runId: runningOnStage() ? x.runId : null }));
  set((s) => ({ ...s, askCharacter: false }));
}
export const closeAskCharacter = () => set((s) => ({ ...s, askCharacter: false }));
export const chooseFace = (assetId: string) => setDraft((x) => ({ ...x, faceAssetId: assetId }));
/** a plan change: the count and the price follow; a result on the stage gives way to the slots (§7.5, the mock's rule) —
 *  never while a run works (the plan is locked) */
function setPlan(f: (p: PlanState) => PlanState): void {
  if (runningOnStage()) return;
  setDraft((x) => ({ ...x, plan: f(x.plan), runId: null }));
}
export const toggleStyle = (s: CarouselStyle) => setPlan((p) => togglePlan(p, s));
export const stepStyle = (s: CarouselStyle, by: 1 | -1) => setPlan((p) => stepPlan(p, s, by));
export const resetPlan = () => setPlan(() => copyPlanState(DEFAULT_PLAN_STATE));
export const setRate = (key: string, rate: number | null, quoted = false) =>
  set((s) => ({ ...s, rates: { ...s.rates, [key]: rate }, quotedRates: { ...s.quotedRates, [key]: quoted } }));

// ── Run ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const POLL_MS = 3_000;
const terminal = (v: Obj | null) => !!v && ["done", "failed", "cancelled"].includes(String(v.status));
function runningOnStage(): boolean {
  const id = S.draft.runId;
  if (!id) return false;
  const r = S.runs[id];
  return !!r && !terminal(r.view);
}
const watchers = new Map<string, ReturnType<typeof setInterval>>();
function watch(id: string): void {
  if (watchers.has(id)) return;
  const tick = async () => {
    const r = S.runs[id];
    if (!r || terminal(r.view)) {
      const t = watchers.get(id);
      if (t) clearInterval(t);
      watchers.delete(id);
      return;
    }
    const v = await readView(id);
    if (v) set((s) => (s.runs[id] ? { ...s, runs: { ...s.runs, [id]: { ...s.runs[id], view: v } } } : s));
  };
  watchers.set(id, setInterval(() => void tick(), POLL_MS));
}
/** an older run on the stage (a reload, a session tile, Reuse's run): its view, then watched while it works */
async function adopt(id: string): Promise<void> {
  const v = await readView(id);
  if (!v) return;
  const cname = St.characterOf(isObj(v.inputs) && typeof v.inputs.characterId === "string" ? v.inputs.characterId : null)?.name ?? "";
  set((s) => (s.runs[id] ? s : { ...s, runs: { ...s.runs, [id]: { startedAt: Date.parse(String(v.createdAt ?? "")) || Date.now(), view: v, sent: null, inSession: false, characterName: cname } } }));
  if (!terminal(v)) watch(id);
}
export async function run(): Promise<void> {
  const d = S.draft;
  const c = St.characterOf(d.characterId);
  const plan = planOf(d.plan);
  if (!d.photo || !c || !plan || runningOnStage() || S.photoBusy) return;
  const id = uuid();
  const faceAssetId = faceIdOf(c.assets?.face ?? [], d.faceAssetId);
  const sent: Sent = { photo: d.photo.url, characterId: c.id, faceAssetId, plan };
  set((s) => ({ ...s, runs: { ...s.runs, [id]: { startedAt: Date.now(), view: null, sent, inSession: true, characterName: c.name } } }));
  setDraft((x) => ({ ...x, runId: id }));
  try {
    const { ref, body } = carouselRunBodyOf({ photo: d.photo.url, characterId: c.id, faceAssetId, plan }, id);
    await runWorkflow(ref, body);
  } catch (e) {
    set((s) => {
      const runs = { ...s.runs };
      delete runs[id];
      return { ...s, runs };
    });
    setDraft((x) => ({ ...x, runId: x.runId === id ? null : x.runId }));
    toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    return;
  }
  const v = await readView(id);
  if (v) set((s) => (s.runs[id] ? { ...s, runs: { ...s.runs, [id]: { ...s.runs[id], view: v } } } : s));
  watch(id);
}
/** a session tile → that run on the stage */
export function showRun(id: string): void {
  setDraft((x) => ({ ...x, runId: id }));
  if (!S.runs[id]) void adopt(id);
}

// ── Retry one slide (§7.5) ──────────────────────────────────────────────────────────────────────────────────────────
const RETRY_MS = 4_000;
const retryWatch = new Map<string, ReturnType<typeof setInterval>>();
function patchRetry(runId: string, i: string, r: Retry): void {
  setDraft((x) => ({ ...x, retries: { ...x.retries, [runId]: { ...(x.retries[runId] ?? {}), [i]: r } } }));
}
function watchRetry(runId: string, i: string, genId: string): void {
  const k = `${runId}#${i}`;
  if (retryWatch.has(k)) return;
  const t = setInterval(async () => {
    const cur = S.draft.retries[runId]?.[i];
    if (!cur || cur.generationId !== genId || cur.status !== "running") {
      clearInterval(t);
      retryWatch.delete(k);
      return;
    }
    const { data } = await createClient().from("generations").select(ROW_COLUMNS).eq("id", genId).maybeSingle();
    if (!data) return;
    const j = rowToJob(data as unknown as GenRow);
    if (j.status === "done") patchRetry(runId, i, { ...cur, status: "done", url: j.images?.[0] ?? null });
    else if (j.status === "error") patchRetry(runId, i, { ...cur, status: "failed", error: j.error ?? "failed" });
  }, RETRY_MS);
  retryWatch.set(k, t);
}
export async function retrySlide(runId: string, i: number): Promise<void> {
  const rec = S.runs[runId];
  if (!rec) return;
  const r = carouselRunOf(runId, rec.view, S.draft.retries[runId], rec.sent ?? undefined);
  const s = r.slides[i];
  if (!s || !canRetry(s) || !s.prompt || !s.images) return;
  const id = uuid();
  const body = retryBodyOf({ prompt: s.prompt, images: s.images, characterId: r.characterId, runId, label: s.key }, id);
  patchRetry(runId, String(i), { generationId: id, status: "running", url: null, error: null });
  const res = await postJson<{ generationId?: string }>("/api/models/run", body).catch((e: unknown) => ({ status: 0, body: { error: e instanceof Error ? e.message : String(e) } as { error?: string; generationId?: string } }));
  if (res.status !== 200) {
    patchRetry(runId, String(i), { generationId: id, status: "failed", url: null, error: res.body.error ?? `HTTP ${res.status}` });
    toast({ kind: "err", title: "Not sent", detail: res.body.error ?? `HTTP ${res.status}` });
    return;
  }
  watchRetry(runId, String(i), res.body.generationId ?? id);
}

// ── Reuse, Start over ───────────────────────────────────────────────────────────────────────────────────────────────
export async function reuse(runId: string): Promise<void> {
  const rec = S.runs[runId];
  const v = rec?.view ?? (await readView(runId));
  const inputs = v && isObj(v.inputs) ? v.inputs : null;
  const sent = rec?.sent ?? null;
  const photo = typeof inputs?.photo === "string" ? inputs.photo : sent?.photo ?? null;
  const cid = typeof inputs?.characterId === "string" ? inputs.characterId : sent?.characterId ?? null;
  if (!photo) return toast({ kind: "err", title: "Not reused", detail: "the run could not be read" });
  const plan = readPlan(inputs?.plan) ?? sent?.plan ?? null;
  const face = typeof inputs?.faceAssetId === "string" ? inputs.faceAssetId : sent?.faceAssetId ?? null;
  setDraft((x) => ({
    ...x,
    photo: x.photo?.url === photo ? x.photo : { url: photo, source: "history", id: null, title: St.characterOf(cid)?.name ?? CAROUSEL_COPY.aPicture, runId },
    characterId: cid,
    faceAssetId: face,
    plan: planStateOf(plan),
    handoff: null,
    opened: null,
  }));
}
export function startOver(): void {
  setDraft(() => emptyDraft());
  set((s) => ({ ...s, photoBusy: false, photoError: null, askCharacter: false, opening: null, openError: null }));
}

// ── the hook ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const read = () => S;
export function useCarouselStore(): Store {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    read,
    read,
  );
}
/** the goldens' door (scripts/studio-ui-golden.mts renders the panes from a given state; nothing else calls it) */
export const carouselTestHooks = {
  get: (): Store => S,
  set: (f: (s: Store) => Store): void => set(f),
  empty: emptyDraft,
};
export type CarouselStore = Store;
