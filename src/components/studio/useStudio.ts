"use client";

// The Studio's Video mode — its state and its calls (slice ST1, 2026-10-17; CHANGES §2–§5, the brief §2 "The wiring").
// A module store (it survives a navigation inside the app — the session strip is "this visit"), the draft saved per user
// and per mode in localStorage (CHANGES §12.5: a reload keeps the draft; Start over clears it).
//   - the hand-off: /studio?mode=video&reel=<id>&for=<character> — our copy of the reel (POST /api/studio/clip; the
//     store's shared copy when it landed, else the per-user copy), her pictures per slot (prepareView.defaultPicks), the
//     outfit's Auto pick starts (the Copy sheet's: POST /api/trending/outfit-pick — the one call that fires without a
//     press, once per clip and character, CHANGES §10.1). A new reel / character in the address starts a fresh draft
//     (the model stays: "the last one used in the Studio").
//   - Prepare: POST /api/studio/prepare with the run's id chosen here, the run view polled meanwhile for the named steps
//     (§4.2); 202 → GET ?run= every 3 s. The answer → the prompt, the settings, the notes, the prepared block. The
//     prepared run stays PAUSED until Run / Start over / a new Prepare cancels it (DELETE /api/workflows/runs/<id>).
//   - Run: ONE workflow run (studioView.runBodyOf — promptOverride + analyze:false); the clip is the trimmed copy Prepare
//     measured, else trimmed first when over the cap (/api/video/trim — Measure refuses a longer clip); then the
//     prepared run is cancelled. The stage follows it: the run view every 3 s (the steps, the outputs) and the model row
//     (useModelRuns — the row carries the workflow stamp) for the finished video.
//   - Reuse: a run's inputs back on the page (its view: the clip, the character entry, the note, the prompt, the settings).
//   - EX2 (2026-10-25): a slot holds ANY picture of hers (pickAssetFor finds it in every kind); her extras are toggles
//     (`herExtras` — Wan: the first props, ≤ 6 with them; Seedance: after the outfit) sent as the character entry's
//     `extras` by Prepare and Run, put back by Reuse (by id) and Open in the Studio (fromRow.videoFromRow).

import { useEffect, useSyncExternalStore } from "react";
import { EXTRA_ROLE, assetById, assetByUrl, extraLabelOf, fetchCharacters, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { posterUrlOf } from "@/lib/poster";
import { uploadFile } from "@/lib/uploadClient";
import { cancelRun, runWorkflow } from "@/lib/workflows/client";
import { toast } from "@/components/ui/feedback";
import { openLibrary } from "@/components/library";
import { trimClip } from "@/components/run/clipSources";
import { pickOf, requestPick } from "@/components/trending/copy/useCopyData";
import type { OutfitMode } from "@/components/trending/copy/copyModel";
import {
  autoOutfitOf, defaultPicks, pickOfAsset, studioModelOf, STUDIO_MODELS,
  type OutfitLike, type PrepareAnswer, type Picks, type RolePick, type StudioKey, type StudioModel,
} from "@/components/studio/prepareView";
import {
  DEFAULT_SETTINGS, MAX_PROPS, STUDIO_COPY, isOverCap, simplePromptOf, outfitSigOf, prepStepsOf, propLabelOf, readStudioParams, runBodyOf, sentSecondsOf, settingsFromPrepared, toggledVideoExtras, withProp,
  type Background, type OutfitChoice, type PrepPhase, type PreparedState, type Prop, type Settings, type StageRun, type StudioClip,
} from "@/components/studio/studioView";
import type { HerExtra } from "@/components/studio/imageView";
import { fetchWardrobe } from "@/lib/wardrobe";
import { prepareBodyOf } from "@/components/studio/prepareView";
import { OPEN_COPY, videoFromRow, type Opened } from "@/components/studio/fromRow";
import { loadFrom } from "@/components/studio/openFrom";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

// ── the draft (Video mode) ─────────────────────────────────────────────────────────────────────────────────────────
export type VideoDraft = {
  v: 1;
  model: StudioKey;
  clip: StudioClip | null;
  characterId: string | null;
  picks: Picks;
  outfit: { mode: OutfitMode; byHand: OutfitLike | null };
  note: string;
  voice: { url: string; name: string } | null;
  /** Wan only (ST3 scope extension): the labelled props (≤ 6) and the background (null = keep the clip's) */
  props: Prop[];
  background: Background | null;
  /** EX2: her extras toggled on, in the order toggled (Wan: before the props, ≤ 6 with them; Seedance: after the outfit) */
  herExtras: HerExtra[];
  prompt: string;
  prepared: PreparedState | null;
  settings: Record<StudioKey, Settings>;
  prep: PrepPhase;
  /** the run on the stage */
  runId: string | null;
  /** the address hand-off this draft was made from ("<reel>|<for>") */
  handoff: string | null;
  /** ST4: the stage's speaker (and the clip tile's hover-play) — on by default; kept across Start over */
  sound: boolean;
  /** OS1: the run this draft was opened from (Open in the Studio) — the status line; null = not opened */
  opened: Opened | null;
};
const emptyDraft = (model: StudioKey = "wan"): VideoDraft => ({
  v: 1, model, clip: null, characterId: null, picks: {}, outfit: { mode: "auto", byHand: null }, note: "", voice: null, props: [], background: null, herExtras: [], prompt: "",
  prepared: null, settings: { wan: { ...DEFAULT_SETTINGS.wan }, seedance: { ...DEFAULT_SETTINGS.seedance } }, prep: { state: "idle" }, runId: null, handoff: null, sound: true, opened: null,
});

type Store = {
  user: string | null;
  draft: VideoDraft;
  /** the transient parts (never saved) */
  clipBusy: string | null;
  clipError: string | null;
  characters: CharacterWithAssets[] | null;
  charError: string | null;
  /** the character menu opened by the hand-off (no For character) */
  askCharacter: boolean;
  /** the runs started here this visit (the session strip), newest first */
  session: StageRun[];
  /** the run views read for runs not started here (an older run on the stage) */
  now: number;
  /** OS1: the row / run being opened (?from=), and why it could not be */
  opening: string | null;
  openError: string | null;
};
let S: Store = { user: null, draft: emptyDraft(), clipBusy: null, clipError: null, characters: null, charError: null, askCharacter: false, session: [], now: Date.now(), opening: null, openError: null };
const subs = new Set<() => void>();
const emit = () => {
  for (const f of subs) f();
};
function set(f: (s: Store) => Store): void {
  S = f(S);
  emit();
}
function setDraft(f: (d: VideoDraft) => VideoDraft): void {
  S = { ...S, draft: f(S.draft) };
  save();
  emit();
}

// ── the draft in localStorage (per user, per mode — CHANGES §12.5) ─────────────────────────────────────────────────
const keyOf = (user: string) => `rs.studio.v1.${user}.video`;
let saveT: ReturnType<typeof setTimeout> | null = null;
function save(): void {
  if (!S.user) return;
  if (saveT) clearTimeout(saveT);
  const user = S.user;
  saveT = setTimeout(() => {
    try {
      const d = S.draft;
      // a preparation in flight is saved as its run id (a reload asks for its answer again)
      localStorage.setItem(keyOf(user), JSON.stringify(d));
    } catch {
      // private mode / quota: the draft lives for this visit only
    }
  }, 250);
}
function load(user: string): VideoDraft | null {
  try {
    const raw = localStorage.getItem(keyOf(user));
    if (!raw) return null;
    const d = JSON.parse(raw) as VideoDraft;
    if (!d || d.v !== 1 || !studioModelOf(d.model)) return null;
    const base = emptyDraft(d.model);
    return { ...base, ...d, opened: d.opened ?? null, props: Array.isArray(d.props) ? d.props.slice(0, MAX_PROPS) : [], background: d.background ?? null, herExtras: Array.isArray(d.herExtras) ? d.herExtras : [], settings: { wan: { ...base.settings.wan, ...d.settings?.wan }, seedance: { ...base.settings.seedance, ...d.settings?.seedance } } };
  } catch {
    return null;
  }
}

// ── reads ────────────────────────────────────────────────────────────────────────────────────────────────────────
async function postJson<T>(url: string, body: unknown): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await fetch(url, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: ((await res.json().catch(() => null)) ?? { error: `HTTP ${res.status}` }) as T & { error?: string } };
}
async function getJson<T>(url: string): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await fetch(url, { cache: "no-store" });
  return { status: res.status, body: ((await res.json().catch(() => null)) ?? { error: `HTTP ${res.status}` }) as T & { error?: string } };
}
/** a run's view, uncached (the page polls it) */
const readView = (id: string) => getJson<Obj>(`/api/workflows/runs/${encodeURIComponent(id)}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uuid = () => crypto.randomUUID();
const cancelQuietly = (id: string) => void cancelRun(id).catch(() => {});

/** a clip's length, read from the file (History / an upload carry none) */
export function probeSeconds(url: string): Promise<number> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") return resolve(0);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const done = (s: number) => {
      v.removeAttribute("src");
      v.load();
      resolve(Number.isFinite(s) && s > 0 ? s : 0);
    };
    v.onloadedmetadata = () => done(v.duration);
    v.onerror = () => done(0);
    setTimeout(() => done(v.duration || 0), 15_000);
    v.src = url;
  });
}

let charactersRead: Promise<CharacterWithAssets[]> | null = null;
function loadCharacters(): void {
  if (S.characters || charactersRead) return;
  charactersRead = fetchCharacters()
    .then((cs) => {
      set((s) => ({ ...s, characters: cs, charError: null }));
      fillPicks();
      return cs;
    })
    .catch((e: unknown) => {
      charactersRead = null;
      set((s) => ({ ...s, charError: e instanceof Error ? e.message : String(e) }));
      return [];
    });
}
/** the characters list, read once for both modes (Carousel mode reads it too — ST2) */
export const ensureCharacters = (): void => loadCharacters();
/** OS1: the characters once they are known (the opened row's pictures are matched against her set) */
export function charactersReady(): Promise<CharacterWithAssets[]> {
  if (S.characters) return Promise.resolve(S.characters);
  loadCharacters();
  return charactersRead ?? Promise.resolve(S.characters ?? []);
}
export const characterOf = (id: string | null): CharacterWithAssets | null => (id ? (S.characters?.find((c) => c.id === id) ?? null) : null);
/** her pictures per slot, filled once the character is known and the slots are empty */
function fillPicks(): void {
  const d = S.draft;
  const c = characterOf(d.characterId);
  if (!c || Object.keys(d.picks).length) return;
  const m = studioModelOf(d.model) ?? STUDIO_MODELS[0];
  setDraft((x) => ({ ...x, picks: defaultPicks(c, m.model) }));
}

/** a reel → our copy → the clip (the hand-off, the picker's Trending tab) */
async function bringReel(reelId: string): Promise<void> {
  set((s) => ({ ...s, clipBusy: reelId, clipError: null }));
  const r = await postJson<{ reel_id: string; url: string; seconds: number; handle: string; network: string; poster: string | null }>("/api/studio/clip", { reel_id: reelId }).catch(
    (e: unknown) => ({ status: 0, body: { error: e instanceof Error ? e.message : String(e) } as never }),
  );
  if (S.clipBusy !== reelId) return;
  if (r.status === 200 && r.body.url) {
    const b = r.body;
    set((s) => ({ ...s, clipBusy: null }));
    setDraft((x) => ({
      ...x,
      clip: { url: b.url, seconds: b.seconds || 0, poster: b.poster ?? posterUrlOf(b.url), source: "trending", reelId: b.reel_id, handle: b.handle, network: b.network },
    }));
    if (!(b.seconds > 0)) {
      const s = await probeSeconds(b.url);
      setDraft((x) => (x.clip?.url === b.url ? { ...x, clip: { ...x.clip, seconds: s } } : x));
    }
  } else set((s) => ({ ...s, clipBusy: null, clipError: r.body.error ?? `HTTP ${r.status}` }));
}

// ── the hand-off from the address (once per new reel / character) ───────────────────────────────────────────────
export function begin(user: string, search: string): void {
  if (S.user !== user) {
    const d = load(user);
    S = { ...S, user, draft: d ?? emptyDraft() };
  }
  loadCharacters();
  const p = readStudioParams(search);
  // OS1: ?from=<row | run> — the draft built from what the row sent (nothing prepared, nothing spent)
  const fromKey = p.from ? `from:${p.from}` : null;
  const key = !fromKey && p.reel ? `${p.reel}|${p.for ?? ""}` : null;
  if (fromKey) {
    if (fromKey !== S.draft.handoff) {
      const old = S.draft.prepared;
      if (old && !old.cancelled) cancelQuietly(old.runId);
      setDraft((x) => ({ ...emptyDraft("wan"), handoff: fromKey, sound: x.sound }));
      set((s) => ({ ...s, askCharacter: false, clipBusy: null, clipError: null, opening: p.from!, openError: null }));
      void openFrom(p.from!, fromKey);
    } else emit();
  } else if (key && key !== S.draft.handoff) {
    // a new hand-off: a fresh draft (the model stays); a prepared run the old draft left paused is cancelled
    const old = S.draft.prepared;
    if (old && !old.cancelled) cancelQuietly(old.runId);
    setDraft((x) => ({ ...emptyDraft(x.model), characterId: p.for, handoff: key, sound: x.sound }));
    set((s) => ({ ...s, askCharacter: !p.for }));
    void bringReel(p.reel!);
    fillPicks();
  } else if (!p.reel && p.for && p.for !== S.draft.characterId) {
    chooseCharacter(p.for);
  } else emit();
  // a preparation that was in flight when the page went away: ask for its answer again
  const prep = S.draft.prep;
  if (prep.state === "preparing") void follow(prep.runId, prep.model);
  for (const r of S.session) if (r.status === "running") watch(r.runId);
  if (S.draft.runId && !S.session.some((r) => r.runId === S.draft.runId)) void adopt(S.draft.runId);
}

/** OS1: the row (its run view when it has one) → the draft, exactly as sent (fromRow.videoFromRow); the outfit's and the
 *  background's names from the wardrobe by their URLs (the pictures stay the row's); the clip's length read from the file
 *  when the row has none */
async function openFrom(id: string, why: string): Promise<void> {
  const [got, cs] = await Promise.all([loadFrom(id), charactersReady()]);
  if (S.draft.handoff !== why) return;
  const r = "error" in got ? got : got.row ? videoFromRow(got.row, got.view, cs.find((c) => c.id === got.row!.character_id) ?? null) : { error: OPEN_COPY.wrongMode("Carousel") };
  if ("error" in r) {
    set((s) => ({ ...s, opening: null, openError: r.error }));
    return;
  }
  set((s) => ({ ...s, opening: null, openError: null }));
  setDraft((x) => ({
    ...x, model: "wan", clip: { ...r.clip, poster: posterUrlOf(r.clip.url) }, characterId: r.characterId, picks: r.picks, outfit: r.outfit, note: r.note, props: r.props, herExtras: r.herExtras,
    background: r.background, prompt: r.prompt, settings: { ...x.settings, wan: r.settings }, prepared: null, prep: { state: "idle" }, runId: null, opened: r.opened,
  }));
  const named = [r.outfit.byHand?.url, r.background?.url].filter((u): u is string => !!u);
  if (named.length) {
    const items = await fetchWardrobe().catch(() => []);
    const nameOf = (u: string) => {
      const it = items.find((w) => w.url === u);
      return it ? displayNameOf(it) : null;
    };
    setDraft((x) => {
      const o = x.outfit.byHand && nameOf(x.outfit.byHand.url);
      const b = x.background && nameOf(x.background.url);
      return { ...x, ...(o ? { outfit: { ...x.outfit, byHand: { ...x.outfit.byHand!, name: o } } } : {}), ...(b ? { background: { ...x.background!, name: b } } : {}) };
    });
  }
  if (!(r.clip.seconds > 0)) {
    const sec = await probeSeconds(r.clip.url);
    setDraft((x) => (x.clip?.url === r.clip.url ? { ...x, clip: { ...x.clip, seconds: sec } } : x));
  }
}

// ── the inputs ───────────────────────────────────────────────────────────────────────────────────────────────────
export function chooseCharacter(id: string): void {
  const c = characterOf(id);
  const m = studioModelOf(S.draft.model) ?? STUDIO_MODELS[0];
  setDraft((x) => ({ ...x, characterId: id, picks: c ? defaultPicks(c, m.model) : {}, outfit: { mode: "auto", byHand: null }, herExtras: [] }));
  set((s) => ({ ...s, askCharacter: false }));
}
export const closeAskCharacter = () => set((s) => ({ ...s, askCharacter: false }));
export function pickPicture(role: CharacterRole, pick: RolePick): void {
  setDraft((x) => ({ ...x, picks: { ...x.picks, [role]: pick } }));
}
/** ST4: "No picture" — the slot goes empty (body / expressions; the face is required): Prepare and Run send the role as
 *  null, the tokens after it move up one */
export function clearPicture(role: CharacterRole): void {
  if (role === "face") return;
  setDraft((x) => ({ ...x, picks: { ...x.picks, [role]: null } }));
}
/** ST4: the speaker on the stage's cards (shared by both cards and the clip tile) */
export const setSound = (on: boolean) => setDraft((x) => ({ ...x, sound: on }));
/** ST4: Simple prompt — the script's text (studioView.simplePromptOf) into the editor as a typed prompt: no prepared
 *  line, no marks. A paused preparation goes (cancelled — it never paid anything), as a new Prepare does. Wan only. */
export function simplePrompt(): void {
  const d = S.draft;
  const m = studioModelOf(d.model) ?? STUDIO_MODELS[0];
  const c = characterOf(d.characterId);
  if (!c || d.prep.state === "preparing" || runningNow()) return;
  const text = simplePromptOf({ model: m, name: c.name, gender: c.gender, picks: d.picks, outfit: !!outfitChoiceOf(d).url, background: !!d.background, note: d.note });
  if (!text) return;
  if (d.prepared && !d.prepared.cancelled) cancelQuietly(d.prepared.runId);
  setDraft((x) => ({ ...x, prompt: text, prepared: null, prep: { state: "idle" } }));
}
/** a picture of hers into a slot — EX2: any kind (a slot is a position: her full-sheet extra may be the face) */
export function pickAssetFor(role: CharacterRole, assetId: string): void {
  const c = characterOf(S.draft.characterId);
  const a = assetById(c, assetId);
  if (a) pickPicture(role, pickOfAsset(a, "picked"));
}
/** EX2: one of her extras toggled in the Extras row (on → off; off → on at the end while one more fits — Wan: with the
 *  props, ≤ 6; Seedance: its extrasMax) */
export function toggleHerExtra(assetId: string): void {
  const d = S.draft;
  const c = characterOf(d.characterId);
  const a = assetById(c, assetId);
  if (!a || a.role !== EXTRA_ROLE) return;
  const m = studioModelOf(d.model) ?? STUDIO_MODELS[0];
  const next = toggledVideoExtras(m, d.herExtras, a, m.key === "wan" ? d.props.length : 0);
  if (next.length === d.herExtras.length && !d.herExtras.some((x) => x.assetId === a.id)) {
    toast({ kind: "err", title: "Not added", detail: m.key === "wan" ? STUDIO_COPY.refsFull : STUDIO_COPY.extrasFull(m.extrasMax) });
    return;
  }
  setDraft((x) => ({ ...x, herExtras: next }));
}
export function pictureFromLibrary(role: CharacterRole): void {
  const c = characterOf(S.draft.characterId);
  openLibrary({
    for: `${c?.name ?? ""} · ${STUDIO_COPY.roles[role]}`.replace(/^ · /, ""),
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
export function setModel(k: StudioKey): void {
  // EX2: her extras kept, within the new model's room (Wan: ≤ 6 with the props)
  const m = studioModelOf(k) ?? STUDIO_MODELS[0];
  setDraft((x) => ({ ...x, model: k, herExtras: x.herExtras.slice(0, m.key === "wan" ? Math.max(0, Math.min(m.extrasMax, MAX_PROPS - x.props.length)) : m.extrasMax) }));
}
export const setNote = (note: string) => setDraft((x) => ({ ...x, note }));
export const setPrompt = (prompt: string) => setDraft((x) => ({ ...x, prompt }));
export function revert(): void {
  setDraft((x) => (x.prepared ? { ...x, prompt: x.prepared.text, settings: { ...x.settings, [x.prepared.model]: { ...x.prepared.settings } } } : x));
}
export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  setDraft((x) => ({ ...x, settings: { ...x.settings, [x.model]: { ...x.settings[x.model], [key]: value } } }));
}
export function setOutfitMode(mode: OutfitMode): void {
  if (mode === "pick" && !S.draft.outfit.byHand) {
    setDraft((x) => ({ ...x, outfit: { ...x.outfit, mode } }));
    openOutfits();
    return;
  }
  setDraft((x) => ({ ...x, outfit: { ...x.outfit, mode } }));
}
export function openOutfits(): void {
  const c = characterOf(S.draft.characterId);
  openLibrary({
    for: c?.name ?? STUDIO_COPY.outfit,
    folder: "outfits",
    current: S.draft.outfit.byHand?.id ?? null,
    onPick: (item) =>
      item
        ? setDraft((x) => ({ ...x, outfit: { mode: "pick", byHand: { id: item.id, url: item.url, name: displayNameOf(item) } } }))
        : setDraft((x) => ({ ...x, outfit: { ...x.outfit, mode: "own" } })), // None in the Library = her own clothes (the Copy sheet's rule)
  });
}
export function tryAgain(): void {
  const d = S.draft;
  if (d.clip?.reelId && d.characterId) requestPick(d.clip.reelId, d.characterId, true);
}
/** the outfit the slot holds now (Auto = her ★ default outfit, else the Haiku pick once it landed) */
export function outfitChoiceOf(d: VideoDraft): OutfitChoice {
  if (d.outfit.mode === "own" || d.outfit.mode === "none") return { mode: d.outfit.mode, id: null, url: null };
  if (d.outfit.mode === "pick") return { mode: "pick", id: d.outfit.byHand?.id ?? null, url: d.outfit.byHand?.url ?? null };
  const c = characterOf(d.characterId);
  const def = c?.default_outfit ? { id: c.default_outfit.id, url: c.default_outfit.url, name: displayNameOf(c.default_outfit) } : null;
  const a = autoOutfitOf(def, d.clip?.reelId && d.characterId ? pickOf(d.clip.reelId, d.characterId) : null);
  if (a.kind === "default") return { mode: "auto", id: a.outfit.id, url: a.outfit.url };
  return a.pick?.kind === "picked" ? { mode: "auto", id: a.pick.outfit.id, url: a.pick.outfit.url } : { mode: "auto", id: null, url: null };
}
/** Auto with no default of hers asks for the pick once per clip + character (a trending reel only — the route reads the
 *  reel's frames) */
export function autoPickIfNeeded(): void {
  const d = S.draft;
  if (d.outfit.mode !== "auto" || !d.clip?.reelId || !d.characterId) return;
  const c = characterOf(d.characterId);
  if (!c || c.default_outfit) return;
  if (!pickOf(d.clip.reelId, d.characterId)) requestPick(d.clip.reelId, d.characterId);
}
export function setVoice(file: File): void {
  if (file.size > 3 * 1024 * 1024) return toast({ kind: "err", title: "Not added", detail: `${file.name}: a voice sample is at most 3 MB` });
  const r = new FileReader();
  r.onload = () => typeof r.result === "string" && setDraft((x) => ({ ...x, voice: { url: r.result as string, name: file.name } }));
  r.readAsDataURL(file);
}
export const clearVoice = () => setDraft((x) => ({ ...x, voice: null }));

// ── the props and the background (ST3 scope extension — Wan only) ─────────────────────────────────────────────────
/** + → the Library on its `props` folder: the picked picture, labelled with its name (editable) */
export function propFromLibrary(): void {
  openLibrary({
    for: STUDIO_COPY.props,
    folder: "props",
    current: null,
    none: false,
    onPick: (item) => {
      if (!item) return;
      const name = displayNameOf(item);
      setDraft((x) => ({ ...x, props: withProp(x.props, { url: item.url, label: propLabelOf(name), name }, x.herExtras.length) }));
    },
  });
}
export function propUpload(file: File): void {
  if (!file.type.startsWith("image/")) return toast({ kind: "err", title: "Not added", detail: `${file.name}: a prop is a picture file` });
  uploadFile(file)
    .then((url) => setDraft((x) => ({ ...x, props: withProp(x.props, { url, label: propLabelOf(file.name), name: file.name }, x.herExtras.length) })))
    .catch((e: unknown) => toast({ kind: "err", title: "Not added", detail: `${file.name}: ${e instanceof Error ? e.message : String(e)}` }));
}
export const setPropLabel = (i: number, label: string) =>
  setDraft((x) => ({ ...x, props: x.props.map((p, k) => (k === i ? { ...p, label: label.replace(/[\n\r]+/g, " ").slice(0, 120) } : p)) }));
export const removeProp = (i: number) => setDraft((x) => ({ ...x, props: x.props.filter((_, k) => k !== i) }));
/** Background: Keep the clip's (null) · Pick… → the Library on its `backgrounds` folder */
export function pickBackground(): void {
  openLibrary({
    for: STUDIO_COPY.background,
    folder: "backgrounds",
    current: S.draft.background?.id ?? null,
    onPick: (item) => setDraft((x) => ({ ...x, background: item ? { id: item.id, url: item.url, name: displayNameOf(item) } : null })),
  });
}
export const keepBackground = () => setDraft((x) => ({ ...x, background: null }));

// ── the clip ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function takeReel(reelId: string): void {
  void bringReel(reelId);
}
export async function takeClipUrl(c: { url: string; seconds: number | null; poster: string | null; source: StudioClip["source"]; runId?: string | null }): Promise<void> {
  set((s) => ({ ...s, clipBusy: null, clipError: null }));
  setDraft((x) => ({ ...x, clip: { url: c.url, seconds: c.seconds ?? 0, poster: c.poster ?? posterUrlOf(c.url), source: c.source, runId: c.runId ?? null } }));
  if (!(c.seconds && c.seconds > 0)) {
    const s = await probeSeconds(c.url);
    setDraft((x) => (x.clip?.url === c.url ? { ...x, clip: { ...x.clip, seconds: s } } : x));
  }
}
export function uploadClip(file: File): void {
  if (!file.type.startsWith("video/")) return toast({ kind: "err", title: "Not added", detail: `${file.name}: a clip is a video file` });
  set((s) => ({ ...s, clipBusy: `upload:${file.name}`, clipError: null }));
  uploadFile(file)
    .then((url) => takeClipUrl({ url, seconds: null, poster: null, source: "upload" }))
    .catch((e: unknown) => set((s) => ({ ...s, clipBusy: null, clipError: e instanceof Error ? e.message : String(e) })));
}

// ── Prepare (§4.1) ───────────────────────────────────────────────────────────────────────────────────────────────
const POLL_MS = 3_000;
const STEPS_MS = 2_000;
let stepsTimer: ReturnType<typeof setInterval> | null = null;
function pollSteps(runId: string, m: StudioModel): void {
  if (stepsTimer) clearInterval(stepsTimer);
  stepsTimer = setInterval(async () => {
    const p = S.draft.prep;
    if (p.state !== "preparing" || p.runId !== runId) {
      if (stepsTimer) clearInterval(stepsTimer);
      return;
    }
    // the prepare route's steps read: an empty list (not a 404) until the run's row exists
    const v = await getJson<{ steps?: { key: string; title: string; status: string }[] }>(`/api/studio/prepare?run=${encodeURIComponent(runId)}&steps=1`).catch(() => null);
    if (!v || v.status !== 200 || !Array.isArray(v.body.steps) || !v.body.steps.length) return;
    const steps = v.body.steps;
    setDraft((x) => (x.prep.state === "preparing" && x.prep.runId === runId ? { ...x, prep: { ...x.prep, steps: prepStepsOf(m, steps) } } : x));
  }, STEPS_MS);
}
function landPrepared(a: PrepareAnswer, m: StudioModel, asked: { clip: string; outfitSig: string }): void {
  const text = typeof a.inputs.prompt === "string" ? a.inputs.prompt : "";
  setDraft((x) => {
    const settings = settingsFromPrepared(m, x.settings[m.key], a.inputs);
    return {
      ...x,
      prompt: text,
      prep: { state: "idle" },
      prepared: { runId: a.run_id, model: m.key, text, cost: a.prepared.cost_usd, notes: a.notes, clipUsed: a.clip, clipAsked: asked.clip, outfitSig: asked.outfitSig, settings },
      settings: { ...x.settings, [m.key]: settings },
    };
  });
}
function failPrepare(runId: string | null, words: string): void {
  setDraft((x) => ({ ...x, prep: { state: "failed", words, runId } }));
}
/** a preparation still running when the page went away (or past the POST's wait): its answer by the GET */
async function follow(runId: string, key: StudioKey): Promise<void> {
  const m = studioModelOf(key) ?? STUDIO_MODELS[0];
  pollSteps(runId, m);
  for (let n = 0; n < 60; n++) {
    const p = S.draft.prep;
    if (p.state !== "preparing" || p.runId !== runId) return;
    const r = await getJson<PrepareAnswer & { status: string }>(`/api/studio/prepare?run=${encodeURIComponent(runId)}`).catch(() => null);
    if (r && r.status === 200 && r.body.inputs) return landPrepared(r.body, m, { clip: S.draft.clip?.url ?? "", outfitSig: outfitSigOf(outfitChoiceOf(S.draft)) });
    if (r && r.status !== 202 && r.status !== 200) return failPrepare(runId, r.body.error ?? `HTTP ${r.status}`);
    await sleep(POLL_MS);
  }
}
export function prepare(): void {
  const d = S.draft;
  const m = studioModelOf(d.model) ?? STUDIO_MODELS[0];
  if (!d.clip || !d.characterId || d.prep.state === "preparing" || runningNow()) return;
  const id = uuid();
  const outfit = outfitChoiceOf(d);
  const asked = { clip: d.clip.url, outfitSig: outfitSigOf(outfit) };
  // a preparation made before goes (it never paid anything; the new one replaces it)
  if (d.prepared && !d.prepared.cancelled) cancelQuietly(d.prepared.runId);
  setDraft((x) => ({ ...x, prep: { state: "preparing", runId: id, model: m.key, steps: prepStepsOf(m, null) }, prepared: x.prepared ? { ...x.prepared, cancelled: true } : null, opened: null }));
  pollSteps(id, m);
  const body = prepareBodyOf(m, {
    clip: d.clip.url, characterId: d.characterId, picks: d.picks, outfitId: outfit.id ?? outfit.url ?? null,
    voice: m.key === "seedance" ? (d.voice?.url ?? null) : null, note: d.note, id,
    props: d.props, backgroundId: d.background?.id ?? null, herExtras: d.herExtras,
  });
  void (async () => {
    try {
      const r = await postJson<PrepareAnswer & { status: string; pending?: boolean }>("/api/studio/prepare", body);
      if (r.status === 200 && r.body.inputs) return landPrepared(r.body, m, asked);
      if (r.status === 202) return void follow(id, m.key);
      failPrepare((r.body as { run_id?: string }).run_id ?? null, r.body.error ?? `HTTP ${r.status}`);
    } catch (e) {
      failPrepare(null, e instanceof Error ? e.message : String(e));
    }
  })();
}

// ── Run (§4.5) ───────────────────────────────────────────────────────────────────────────────────────────────────
const runningNow = () => S.session.some((r) => r.status === "running" && r.runId === S.draft.runId);
const watchers = new Map<string, ReturnType<typeof setInterval>>();
function patchRun(id: string, p: Partial<StageRun>): void {
  set((s) => ({ ...s, session: s.session.map((r) => (r.runId === id ? { ...r, ...p } : r)) }));
}
/** a run's view → the stage's fields */
function fromView(v: Obj): Partial<StageRun> {
  const status = String(v.status ?? "");
  const outs = isObj(v.outputs) ? v.outputs : {};
  const video = typeof outs.video === "string" ? outs.video : Array.isArray(outs.video) && typeof outs.video[0] === "string" ? (outs.video[0] as string) : null;
  const cost = isObj(v.cost) ? Number(v.cost.paidUsd) || 0 : 0;
  const failedStep = Array.isArray(v.steps) ? (v.steps as Obj[]).find((s) => s.status === "failed") : undefined;
  if (status === "done") return { status: "done", video, ...(cost > 0 ? { usd: cost } : {}) };
  if (status === "failed" || status === "cancelled") return { status: "failed", error: String(failedStep?.error ?? v.error ?? status) };
  return { status: "running" };
}
function watch(id: string): void {
  if (watchers.has(id)) return;
  const t = setInterval(async () => {
    const r = S.session.find((x) => x.runId === id);
    if (!r || r.status !== "running") {
      clearInterval(t);
      watchers.delete(id);
      return;
    }
    const v = await readView(id).catch(() => null);
    if (v && v.status === 200) patchRun(id, fromView(v.body));
  }, POLL_MS);
  watchers.set(id, t);
}
/** the model row landed done (Realtime — useModelRuns): the stage flips before the next poll */
export function rowLanded(runId: string, video: string | null, failed: string | null): void {
  const r = S.session.find((x) => x.runId === runId);
  if (!r || r.status !== "running") return;
  if (video) patchRun(runId, { status: "done", video });
  else if (failed) patchRun(runId, { status: "failed", error: failed });
}
/** an older run on the stage (a reload, Reuse's run): its view once */
async function adopt(id: string): Promise<void> {
  const v = await readView(id).catch(() => null);
  if (!v || v.status !== 200) return;
  const b = v.body;
  const inputs = isObj(b.inputs) ? b.inputs : {};
  const wf = isObj(b.workflow) ? b.workflow : {};
  const m = STUDIO_MODELS.find((x) => x.workflow === `builtin:${String(wf.slug ?? "")}`) ?? STUDIO_MODELS[0];
  const person = Array.isArray(inputs.characters) && isObj(inputs.characters[0]) ? inputs.characters[0] : {};
  const c = characterOf(typeof person.characterId === "string" ? person.characterId : null);
  const clipUrl = typeof inputs.clip === "string" ? inputs.clip : null;
  const run: StageRun = {
    runId: id, model: m.key, status: "running", startedAt: Date.parse(String(b.createdAt ?? "")) || Date.now(), video: null, error: null,
    characterName: c?.name ?? "", resolution: String(inputs.resolution ?? DEFAULT_SETTINGS[m.key].resolution), seconds: typeof inputs.duration === "number" ? inputs.duration : 0, usd: 0,
    clip: clipUrl ? { url: clipUrl, poster: posterUrlOf(clipUrl), seconds: 0 } : null,
  };
  set((s) => (s.session.some((r) => r.runId === id) ? s : { ...s, session: [{ ...run, ...fromView(b) } as StageRun, ...s.session] }));
  if (S.session.find((r) => r.runId === id)?.status === "running") watch(id);
}
export async function run(price: { seconds: number; usd: number }): Promise<void> {
  const d = S.draft;
  const m = studioModelOf(d.model) ?? STUDIO_MODELS[0];
  const c = characterOf(d.characterId);
  if (!d.clip || !c || !d.prompt.trim() || runningNow() || d.prep.state === "preparing") return;
  const id = uuid();
  const st = d.settings[m.key];
  const local: StageRun = {
    runId: id, model: m.key, status: "running", startedAt: Date.now(), video: null, error: null, characterName: c.name, resolution: st.resolution,
    seconds: price.seconds || sentSecondsOf(m, d.clip.seconds, st.duration), usd: price.usd, clip: { url: d.clip.url, poster: d.clip.poster, seconds: d.clip.seconds },
  };
  set((s) => ({ ...s, session: [local, ...s.session] }));
  setDraft((x) => ({ ...x, runId: id }));
  try {
    // the clip: the trimmed copy Prepare measured (same clip, same model), else trimmed now when over the cap
    const p = d.prepared;
    let clip = p && !p.cancelled && p.model === m.key && p.clipAsked === d.clip.url && p.clipUsed ? p.clipUsed : d.clip.url;
    if (clip === d.clip.url && isOverCap(m, d.clip.seconds)) clip = await trimClip(d.clip.url, m.cap);
    const { ref, body } = runBodyOf(
      { model: m, clip, characterId: c.id, picks: d.picks, outfit: outfitChoiceOf(d), note: d.note, prompt: d.prompt, settings: st, voice: d.voice?.url ?? null, props: d.props, background: d.background, herExtras: d.herExtras },
      id,
    );
    await runWorkflow(ref, body);
  } catch (e) {
    set((s) => ({ ...s, session: s.session.filter((r) => r.runId !== id) }));
    setDraft((x) => ({ ...x, runId: x.runId === id ? null : x.runId }));
    toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    return;
  }
  // the paused preparation goes (its prompt is what was sent; nothing of it was ever paid)
  const p = S.draft.prepared;
  if (p && !p.cancelled) {
    cancelQuietly(p.runId);
    setDraft((x) => (x.prepared ? { ...x, prepared: { ...x.prepared, cancelled: true } } : x));
  }
  watch(id);
}
/** the run a session tile names, on the stage */
export const showRun = (id: string) => setDraft((x) => ({ ...x, runId: id }));

// ── Reuse (§5): a run's inputs back on the page ─────────────────────────────────────────────────────────────────
export async function reuse(id: string): Promise<void> {
  const v = await readView(id).catch(() => null);
  if (!v || v.status !== 200) return toast({ kind: "err", title: "Not reused", detail: v?.body.error ?? "the run could not be read" });
  const b = v.body;
  const inputs = isObj(b.inputs) ? b.inputs : {};
  const wf = isObj(b.workflow) ? b.workflow : {};
  const m = STUDIO_MODELS.find((x) => x.workflow === `builtin:${String(wf.slug ?? "")}`) ?? STUDIO_MODELS[0];
  const person = Array.isArray(inputs.characters) && isObj(inputs.characters[0]) ? inputs.characters[0] : {};
  const cid = typeof person.characterId === "string" ? person.characterId : null;
  const c = characterOf(cid);
  const refs = isObj(person.refAssets) ? person.refAssets : {};
  const picks: Picks = {};
  const defs = c ? defaultPicks(c, m.model) : {};
  for (const role of ["face", "body", "expressions"] as const) {
    const r = refs[role];
    // ST4: null = the run went without that picture ("No picture"); absent = her picture for the model, as the run had it
    if (r === null && role !== "face") {
      picks[role] = null;
      continue;
    }
    if (r === undefined && defs[role]) {
      picks[role] = defs[role];
      continue;
    }
    if (typeof r !== "string") continue;
    // EX2: any picture of hers (a slot is a position), by its id or its URL
    const a = assetById(c, r) ?? assetByUrl(c, r);
    picks[role] = a ? pickOfAsset(a, "picked") : { url: r, assetId: null, name: null, forUse: "any", star: false, rule: "picked" };
  }
  // EX2: her extras by id (one no longer hers is left out)
  const herExtras: HerExtra[] = (Array.isArray(person.extras) ? (person.extras as unknown[]) : []).flatMap((x) => {
    const a = typeof x === "string" ? assetById(c, x) : null;
    return a && a.role === EXTRA_ROLE ? [{ assetId: a.id, url: a.url, label: extraLabelOf(a) }] : [];
  });
  const who = Array.isArray(b.steps) ? (b.steps as Obj[]).find((s) => s.key === "who") : undefined;
  const whoRefs = who && isObj(who.outputs) && isObj(who.outputs.references) ? who.outputs.references : {};
  const ofit = isObj(whoRefs.outfit) ? whoRefs.outfit : null;
  const outfitId = person.outfitId;
  const outfit: VideoDraft["outfit"] =
    outfitId === null ? { mode: "own", byHand: null } : typeof outfitId === "string" ? { mode: "pick", byHand: { id: outfitId, url: typeof ofit?.url === "string" ? ofit.url : "", name: typeof ofit?.name === "string" ? ofit.name : STUDIO_COPY.outfit } } : { mode: "auto", byHand: null };
  const promptStep = Array.isArray(b.steps) ? (b.steps as Obj[]).find((s) => s.key === (m.key === "wan" ? "prompt" : "settings")) : undefined;
  const sent = typeof inputs.promptOverride === "string" ? inputs.promptOverride : promptStep && isObj(promptStep.outputs) && typeof promptStep.outputs.promptWire === "string" ? promptStep.outputs.promptWire : "";
  const st: Settings = {
    resolution: typeof inputs.resolution === "string" ? inputs.resolution : DEFAULT_SETTINGS[m.key].resolution,
    duration: typeof inputs.duration === "number" ? inputs.duration : "auto",
    ratio: typeof inputs.ratio === "string" ? inputs.ratio : DEFAULT_SETTINGS[m.key].ratio,
    audio: typeof inputs.audio === "boolean" ? inputs.audio : true,
    seed: typeof inputs.seed === "number" ? String(inputs.seed) : "",
  };
  const clipUrl = typeof inputs.clip === "string" ? inputs.clip : null;
  // the props as sent (url + label), the background by its wardrobe id (its picture from the Library list)
  const props: Prop[] = Array.isArray(inputs.props)
    ? (inputs.props as unknown[]).flatMap((p) => (isObj(p) && typeof p.url === "string" ? [{ url: p.url, label: typeof p.label === "string" ? p.label : "", name: (p.url.split("/").pop() ?? "").split("?")[0] }] : [])).slice(0, MAX_PROPS)
    : [];
  let background: Background | null = null;
  if (typeof inputs.backgroundId === "string") {
    const item = (await fetchWardrobe().catch(() => [])).find((x) => x.id === inputs.backgroundId);
    background = { id: inputs.backgroundId, url: item?.url ?? "", name: item ? displayNameOf(item) : STUDIO_COPY.background };
  }
  const old = S.draft.prepared;
  if (old && !old.cancelled) cancelQuietly(old.runId);
  setDraft((x) => ({
    ...x,
    model: m.key,
    characterId: cid,
    picks,
    outfit,
    note: typeof inputs.extra === "string" ? inputs.extra : "",
    props,
    background,
    herExtras,
    prompt: sent,
    prepared: null,
    prep: { state: "idle" },
    settings: { ...x.settings, [m.key]: st },
    clip: clipUrl ? { url: clipUrl, seconds: 0, poster: posterUrlOf(clipUrl), source: "history", runId: id } : x.clip,
    handoff: null,
    opened: null,
  }));
  if (clipUrl) {
    const s = await probeSeconds(clipUrl);
    setDraft((x) => (x.clip?.url === clipUrl ? { ...x, clip: { ...x.clip, seconds: s } } : x));
  }
}

// ── Start over (§2) ──────────────────────────────────────────────────────────────────────────────────────────────
export function startOver(): void {
  const p = S.draft.prepared;
  if (p && !p.cancelled) cancelQuietly(p.runId);
  const prep = S.draft.prep;
  if (prep.state === "preparing") cancelQuietly(prep.runId);
  setDraft((x) => ({ ...emptyDraft(x.model), sound: x.sound }));
  set((s) => ({ ...s, clipBusy: null, clipError: null, askCharacter: false, opening: null, openError: null }));
}

// ── the hook ─────────────────────────────────────────────────────────────────────────────────────────────────────
const read = () => S;
export function useStudioStore(): Store {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    read,
    read,
  );
}
/** a clock for the running card's "0:48" (one tick a second while a run on the stage works) */
export function useTicker(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set((s) => ({ ...s, now: Date.now() })), 1000);
    return () => clearInterval(t);
  }, [on]);
}

/** the goldens' door (scripts/studio-ui-golden.mts renders the panes from a given state; nothing else calls it) */
export const studioTestHooks = {
  get: (): Store => S,
  set: (f: (s: Store) => Store): void => set(f),
  empty: emptyDraft,
};
export type StudioStore = Store;
