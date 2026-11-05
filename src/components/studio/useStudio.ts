"use client";

// The Studio's Video mode — its state and its calls (slice ST1, 2026-10-17; CHANGES §2–§5, the brief §2 "The wiring").
// A module store (it survives a navigation inside the app — the session strip is "this visit"), the draft saved per user
// and per mode in localStorage (CHANGES §12.5: a reload keeps the draft; Start over clears it).
//   - the hand-off: /studio?mode=video&reel=<id>&for=<character> — our copy of the reel (POST /api/studio/clip; the
//     store's shared copy when it landed, else the per-user copy), her pictures per slot (prepareView.defaultPicks), the
//     outfit by the default rule (AN1, 2026-10-29 — no Auto, no outfit pick: her ★ default outfit, else None;
//     copyModel.outfitNowOf). Nothing fires without a press. A new reel / character in the address starts a fresh draft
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
import { inLanes, trimClip } from "@/components/run/clipSources";
import { outfitNowOf } from "@/components/trending/copy/copyModel";
import {
  defaultPicks, pickOfAsset, studioModelOf, STUDIO_MODELS,
  type OutfitLike, type PrepareAnswer, type Picks, type RolePick, type StudioKey, type StudioModel,
} from "@/components/studio/prepareView";
import {
  DEFAULT_SETTINGS, MAX_PROPS, STUDIO_COPY, isOverCap, simplePromptOf, outfitSigOf, prepStepsOf, propLabelOf, readStudioParams, runBodyOf, sentSecondsOf, settingsFromPrepared, toggledVideoExtras, withProp,
  herExtrasOfNumbering, herNumberingOf, herPicksFromSlots, picksOfNumbering, picsSigOf, toggledHerPicks, withAddedPic,
  type AddedPic, type Background, type HerNumbering, type HerPicks, type OutfitChoice, type PrepPhase, type PreparedState, type Prop, type Settings, type StageRun, type StudioClip,
  BULK_CONCURRENCY, BULK_COPY, bulkEffectiveOf, bulkHandoffOf, bulkNumberingOf, bulkOutfitOf, bulkOwnOf, bulkRediffOf, bulkRound12Of, bulkRunSourceOf, bulkSecondsOf, bulkSimplePromptOf, bulkStaleOf, bulkStateOf, newBulkOf,
  type BulkDraft, type BulkInputs, type BulkReel, type BulkRun, type ReelsSource,
} from "@/components/studio/studioView";
import { fetchRunOutputs } from "@/components/studio/bulk/bulkReads";
import type { HerExtra } from "@/components/studio/imageView";
import { fetchWardrobe } from "@/lib/wardrobe";
import { prepareBodyOf } from "@/components/studio/prepareView";
import { OPEN_COPY, videoFromRow, type Opened } from "@/components/studio/fromRow";
import { loadFrom } from "@/components/studio/openFrom";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

// ── the draft (Video mode) ─────────────────────────────────────────────────────────────────────────────────────────
/** round 11 (SR2 — CHANGES §3.4, BRIEF decision 6): the outfit is ONE row — her ★ default (or a Library pick) · × for no
 *  outfit picture. Round 10's `own` and `none` (both sent `outfitId: null`) are one state, "none"; `own` is read as it on
 *  load, Reuse and Open in the Studio. (The Copy sheet keeps its three modes — copyModel.OUTFIT_MODES.) */
export type StudioOutfitMode = "pick" | "none";
export const STUDIO_OUTFIT_MODES: readonly StudioOutfitMode[] = ["pick", "none"];
/** a stored / handed-over mode → the Studio's: "own" → "none"; anything unknown (the retired Auto) → null (not chosen) */
export const studioOutfitModeOf = (m: unknown): StudioOutfitMode | null => (m === "own" ? "none" : STUDIO_OUTFIT_MODES.includes(m as StudioOutfitMode) ? (m as StudioOutfitMode) : null);
export type VideoDraft = {
  v: 1;
  /** round 11 (SR4 — BRIEF decision 4): the Wan key holds a single draft or a bulk (`kind: "bulk"`, studioView.BulkDraft);
   *  a stored draft with no `kind` is a single */
  kind?: "single";
  model: StudioKey;
  clip: StudioClip | null;
  characterId: string | null;
  picks: Picks;
  /** round 11 (SR2 — Wan): her pictures as ONE grid of ticks (studioView.herNumberingOf); null = read from `picks` +
   *  `herExtras` (her ★ defaults, a draft from before round 11, Reuse, Open in the Studio) until a tile is clicked.
   *  Seedance keeps its slots (`picks`) and its extras toggles (`herExtras`). */
  pics?: HerPicks | null;
  /** round 11: the prompt on the page was written by Simple prompt (the status block says so while it is there) */
  simple?: boolean;
  /** AN1: mode null = not chosen yet — the default rule (her ★ default outfit, else None; copyModel.outfitNowOf) */
  outfit: { mode: StudioOutfitMode | null; byHand: OutfitLike | null };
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
  /** OS1: the run this draft was opened from (Open in the Studio) — the status line; null = not opened */
  opened: Opened | null;
  /** round 11: when it was last saved (ms) — the front door's Continue row ("12 min ago"); written by save() */
  savedAt?: number;
};
const emptyDraft = (model: StudioKey = "wan"): VideoDraft => ({
  v: 1, model, clip: null, characterId: null, picks: {}, pics: null, simple: false, outfit: { mode: null, byHand: null }, note: "", voice: null, props: [], background: null, herExtras: [], prompt: "",
  prepared: null, settings: { wan: { ...DEFAULT_SETTINGS.wan }, seedance: { ...DEFAULT_SETTINGS.seedance } }, prep: { state: "idle" }, runId: null, handoff: null, opened: null,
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
  /** round 11 (SR4): the Wan draft is a bulk — the shared inputs + one row per reel; `draft` is then the view of it the
   *  page shows: the shared inputs (the table's left pane, `view` null) or one reel's (its single screen, `view` = its
   *  index — the address's `?open=`), every change written back into the bulk (absorb) */
  bulk: BulkDraft | null;
  view: number | null;
};
let S: Store = { user: null, draft: emptyDraft(), clipBusy: null, clipError: null, characters: null, charError: null, askCharacter: false, session: [], now: Date.now(), opening: null, openError: null, bulk: null, view: null };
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
  // round 11 (SR4): in a bulk the draft is a view of it — the change goes back into the bulk (the shared inputs, or the
  // opened reel's own); round 12 (F4): a reel whose pictures it changed goes stale (the view re-read when one did)
  if (S.bulk) {
    const next = absorb(S.bulk, S.view, S.draft);
    const bulk = withStale(S.bulk, next);
    S = bulk === next ? { ...S, bulk } : withStage({ ...S, bulk, draft: viewDraftOf(bulk, S.view) });
  }
  save();
  emit();
}

// ── the draft in localStorage (per user, per mode — CHANGES §12.5) ─────────────────────────────────────────────────
const keyOf = (user: string) => (user.endsWith("|seedance") ? `rs.studio.v1.${user.slice(0, -"|seedance".length)}.seedance` : `rs.studio.v1.${user}.video`); // round 11 SR1: /studio/seedance begins as "<user>|seedance" — its own draft
let saveT: ReturnType<typeof setTimeout> | null = null;
/** the save waiting on its 250 ms (its key and its draft fixed when it was asked) */
let pendingSave: (() => void) | null = null;
function save(): void {
  if (!S.user) return;
  if (saveT) clearTimeout(saveT);
  // round 11: the user (= the mode's key) AND the draft as they are now — a hop wan ↔ seedance inside the 250 ms swaps
  // S.draft (begin), and the old timer must not write the new mode's draft under the old key (SR1's finding)
  const user = S.user;
  // round 11 (SR4): the bulk IS the Wan draft (the same key, `kind: "bulk"`); else the single (`kind: "single"`)
  const d: VideoDraft | BulkDraft = S.bulk ?? { ...S.draft, kind: "single" };
  pendingSave = () => {
    try {
      // a preparation in flight is saved as its run id (a reload asks for its answer again); round 11: `savedAt` — the
      // front door's Continue row orders and times the drafts by it
      localStorage.setItem(keyOf(user), JSON.stringify({ ...d, savedAt: Date.now() }));
    } catch {
      // private mode / quota: the draft lives for this visit only
    }
  };
  saveT = setTimeout(flushSave, 250);
}
/** round 11: the waiting save written now (begin() before it swaps the draft for another mode's) */
function flushSave(): void {
  if (saveT) clearTimeout(saveT);
  saveT = null;
  const f = pendingSave;
  pendingSave = null;
  f?.();
}
/** round 11 (SR1 ∥ SR2): Wan keeps round 10's `.video` key; Seedance has its own (`.seedance` — the store begins as
 *  "<user>|seedance", keyOf maps it). A `.video` draft left on Seedance from before round 11 moves, once, to the Seedance
 *  key (only when that one is still empty — a newer Seedance draft wins) and `.video` starts empty: it is never opened as
 *  Wan's. */
const SEEDANCE_USER = "|seedance";
function moveSeedanceDraft(user: string, raw: string): void {
  try {
    const to = keyOf(`${user}${SEEDANCE_USER}`);
    if (!localStorage.getItem(to)) localStorage.setItem(to, raw);
    localStorage.removeItem(keyOf(user));
  } catch {
    // private mode / quota: nothing moves
  }
}
/** round 11 (SR4): the key's value → the bulk (`kind: "bulk"`, normalised; a bad one → nothing) or the single */
function loadAny(user: string): { draft: VideoDraft | null; bulk: BulkDraft | null } {
  try {
    const raw = localStorage.getItem(keyOf(user));
    const v = raw ? (JSON.parse(raw) as { kind?: unknown }) : null;
    if (v && v.kind === "bulk") return { draft: null, bulk: user.endsWith(SEEDANCE_USER) ? null : bulkFromStored(v) };
  } catch {
    return { draft: null, bulk: null };
  }
  return { draft: load(user), bulk: null };
}
/** a stored bulk, read defensively (a reel without an id goes; the transient parts as they were saved). Round 12 (F1):
 *  one saved before it loses its shared outfit, background and props (each reel's own are kept — bulkRound12Of) */
function bulkFromStored(v: unknown): BulkDraft | null {
  if (!isObj(v) || !Array.isArray(v.reels) || !isObj(v.shared) || typeof v.handoff !== "string") return null;
  const sh = v.shared as Partial<BulkInputs>;
  const base = newBulkOf([], typeof sh.characterId === "string" ? sh.characterId : null, v.src === "trending" || v.src === "saved" ? (v.src as ReelsSource) : null);
  const pics = sh.pics && Array.isArray(sh.pics.ticked) && Array.isArray(sh.pics.added) ? sh.pics : null;
  const reels: BulkReel[] = (v.reels as unknown[]).flatMap((r) => {
    if (!isObj(r) || typeof r.id !== "string") return [];
    const x = r as Partial<BulkReel>;
    return [{
      id: r.id, clip: isObj(x.clip) && typeof x.clip.url === "string" ? x.clip : null, clipError: typeof x.clipError === "string" ? x.clipError : null, out: x.out === true, ticked: x.ticked === true,
      own: isObj(x.own) ? (x.own as BulkReel["own"]) : {}, prompt: typeof x.prompt === "string" ? x.prompt : "", simple: x.simple === true, prepared: isObj(x.prepared) ? (x.prepared as PreparedState) : null,
      prep: isObj(x.prep) && typeof x.prep.state === "string" ? (x.prep as PrepPhase) : { state: "idle" }, run: isObj(x.run) && typeof x.run.status === "string" ? (x.run as BulkRun) : null,
      ...(x.stale === true ? { stale: true } : {}),
    }];
  });
  if (!reels.length) return null;
  return bulkRound12Of({
    ...base, handoff: v.handoff, reels, ...(typeof v.savedAt === "number" ? { savedAt: v.savedAt } : {}),
    shared: {
      ...base.shared, picks: isObj(sh.picks) ? (sh.picks as Picks) : {}, pics, herExtras: Array.isArray(sh.herExtras) ? sh.herExtras : [],
      outfit: { mode: studioOutfitModeOf(sh.outfit?.mode), byHand: sh.outfit?.byHand ?? null }, note: typeof sh.note === "string" ? sh.note : "",
      props: Array.isArray(sh.props) ? sh.props.slice(0, MAX_PROPS) : [], background: sh.background ?? null, settings: { ...base.shared.settings, ...(isObj(sh.settings) ? sh.settings : {}) },
    },
  });
}
function load(user: string): VideoDraft | null {
  try {
    const raw = localStorage.getItem(keyOf(user));
    if (!raw) return null;
    const d = JSON.parse(raw) as VideoDraft;
    if (!d || d.v !== 1 || !studioModelOf(d.model)) return null;
    if (d.model === "seedance" && !user.endsWith(SEEDANCE_USER)) {
      moveSeedanceDraft(user, raw);
      return null;
    }
    const base = emptyDraft(d.model);
    // AN1: a draft saved with the retired Auto (or anything unknown) reads as not chosen — the default rule; round 11:
    // "own" reads as "none" (one state)
    const outfit = { mode: studioOutfitModeOf(d.outfit?.mode), byHand: d.outfit?.byHand ?? null };
    // round 11: the grid's ticks as saved (a draft from before round 11 has none — read from its slots)
    const pics = d.pics && Array.isArray(d.pics.ticked) && Array.isArray(d.pics.added) ? { ticked: d.pics.ticked.filter((k) => typeof k === "string"), added: d.pics.added.filter((x) => !!x && typeof x.url === "string") } : null;
    return { ...base, ...d, outfit, pics, simple: d.simple === true, opened: d.opened ?? null, props: Array.isArray(d.props) ? d.props.slice(0, MAX_PROPS) : [], background: d.background ?? null, herExtras: Array.isArray(d.herExtras) ? d.herExtras : [], settings: { wan: { ...base.settings.wan, ...d.settings?.wan }, seedance: { ...base.settings.seedance, ...d.settings?.seedance } } };
  } catch {
    return null;
  }
}

// ── round 11 (SR4): the bulk — the Wan draft as one row per reel (studioView's BulkDraft) ─────────────────────────────
// The page always draws `S.draft`; in a bulk it is a VIEW of it (viewDraftOf): the shared inputs (the table's left pane)
// or the opened reel's own over them (its single screen — VideoMode, unchanged). Every change to the view goes back into
// the bulk (absorb): the left pane's into the shared inputs (each reel keeps what it had of its own), a reel's into its
// own changes (equal to the shared = as for all), its prompt, its preparation. The bulk's own actions (the clips, Prepare
// all, Simple prompts, the runs, the poll) write the reels by index (patchReel). Round 12 (SR5, 2026-11-05 — BRIEF F1–F4):
// the shared inputs never hold an outfit, a background or props (studioView.bulkSharedOf); a reel's row adds its own
// (+ Outfit, + Picture, × — bulkOutfitFromLibrary …), through its view as its screen does; every change is settled by
// studioView.bulkStaleOf (a reel whose pictures changed after its prompt was written goes stale — withStale).
const WAN = (): StudioModel => studioModelOf("wan") ?? STUDIO_MODELS[0];
/** the draft the page shows for the bulk's view: the shared inputs (`view` null) or reel `view`'s */
function viewDraftOf(b: BulkDraft, view: number | null): VideoDraft {
  const eff = bulkEffectiveOf(b, view);
  const r = view === null ? null : (b.reels[view] ?? null);
  return {
    ...emptyDraft("wan"),
    characterId: eff.characterId, picks: eff.picks, pics: eff.pics, herExtras: eff.herExtras, outfit: eff.outfit, note: eff.note, props: eff.props, background: eff.background,
    settings: { wan: { ...eff.settings }, seedance: { ...DEFAULT_SETTINGS.seedance } },
    clip: r?.clip ?? null, prompt: r?.prompt ?? "", simple: r?.simple ?? false, prepared: r?.prepared ?? null, prep: r?.prep ?? { state: "idle" },
    runId: r?.run?.runId || null, handoff: b.handoff, opened: null, ...(b.savedAt ? { savedAt: b.savedAt } : {}),
  };
}
/** a view's inputs as the bulk keeps them */
const inputsOfDraft = (d: VideoDraft): BulkInputs => ({
  characterId: d.characterId, picks: d.picks, pics: d.pics ?? null, herExtras: d.herExtras, outfit: d.outfit, note: d.note, props: d.props, background: d.background, settings: { ...d.settings.wan },
});
/** the view's change → the bulk: the shared inputs (the reels keep their own values), or the reel's own + its prompt and
 *  preparation; her switched on a reel's screen is the bulk's (she is every reel's) */
function absorb(b: BulkDraft, view: number | null, d: VideoDraft): BulkDraft {
  const c = characterOf(d.characterId);
  if (view === null) return bulkRediffOf(b, inputsOfDraft(d), c);
  let bb = b;
  if (d.characterId !== b.shared.characterId) bb = bulkRediffOf(b, { ...b.shared, characterId: d.characterId, picks: d.picks, pics: null, herExtras: [] }, c);
  const r = bb.reels[view];
  if (!r) return bb;
  const reels = bb.reels.slice();
  reels[view] = { ...r, own: bulkOwnOf(bb.shared, inputsOfDraft(d), c), prompt: d.prompt, simple: !!d.simple, prepared: d.prepared, prep: d.prep, ...(d.clip ? { clip: d.clip } : {}) };
  return { ...bb, reels };
}
/** round 12 (F4): one change to the bulk settled — the reels whose pictures it changed after their prompts were written go
 *  stale and their paused prepared runs are cancelled (nothing of them was ever paid); a prompt written again clears it */
function withStale(prev: BulkDraft, next: BulkDraft): BulkDraft {
  const r = bulkStaleOf(prev, next, characterOf(next.shared.characterId));
  for (const id of r.cancel) cancelQuietly(id);
  return r.bulk;
}
/** the opened reel's run on the stage (VideoMode reads the session): its run as a StageRun, kept in step with the bulk */
function stageOfReel(b: BulkDraft, i: number, prev: StageRun | undefined): StageRun | null {
  const r = b.reels[i];
  const run = r?.run;
  if (!run?.runId) return null;
  const eff = bulkEffectiveOf(b, i);
  return {
    runId: run.runId, model: "wan", status: run.status, startedAt: run.startedAt, video: run.video ?? prev?.video ?? null, error: run.error, characterName: characterOf(b.shared.characterId)?.name ?? "",
    resolution: eff.settings.resolution, seconds: bulkSecondsOf(b, i), usd: run.usd || (prev?.usd ?? 0), clip: r.clip ? { url: r.clip.url, poster: r.clip.poster, seconds: r.clip.seconds } : null,
  };
}
function withStage(s: Store): Store {
  if (!s.bulk || s.view === null) return s;
  const prev = s.session.find((x) => x.runId === s.bulk!.reels[s.view!]?.run?.runId);
  const st = stageOfReel(s.bulk, s.view, prev);
  if (!st) return s;
  // a run the session already follows (watch / the row landing) keeps its newer word until the bulk's says done / failed
  const next = prev && prev.status !== "running" && st.status === "running" ? { ...st, status: prev.status, video: prev.video, error: prev.error } : st;
  return { ...s, session: prev ? s.session.map((x) => (x.runId === next.runId ? next : x)) : [next, ...s.session] };
}
/** the bulk changed by its own actions: the view re-read from it, saved, drawn */
function patchBulk(f: (b: BulkDraft) => BulkDraft): void {
  if (!S.bulk) return;
  const bulk = withStale(S.bulk, f(S.bulk));
  S = withStage({ ...S, bulk, draft: viewDraftOf(bulk, S.view) });
  save();
  emit();
}
const patchReel = (i: number, f: (r: BulkReel) => BulkReel): void => patchBulk((b) => (b.reels[i] ? { ...b, reels: b.reels.map((r, k) => (k === i ? f(r) : r)) } : b));
/** a single-screen writer aimed at reel `i` (its preparation landing after the page moved on): through its view */
function patchReelDraft(i: number, f: (d: VideoDraft) => VideoDraft): void {
  if (!S.bulk || !S.bulk.reels[i]) return;
  const d = f(viewDraftOf(S.bulk, i));
  const next = absorb(S.bulk, i, d);
  const bulk = withStale(S.bulk, next);
  S = withStage({ ...S, bulk, draft: S.view === i && bulk === next ? d : viewDraftOf(bulk, S.view) });
  save();
  emit();
}
/** the draft a preparation belongs to — the single draft while it still waits for THAT run, or the bulk's reel whose
 *  run it is; null = gone (Start over, a new hand-off, another mode's draft now): its answer is dropped */
function prepOwner(runId: string): { d: VideoDraft; patch: (f: (d: VideoDraft) => VideoDraft) => void } | null {
  if (S.bulk) {
    const i = S.bulk.reels.findIndex((r) => r.prep.state === "preparing" && r.prep.runId === runId);
    return i < 0 ? null : { d: viewDraftOf(S.bulk, i), patch: (f) => patchReelDraft(i, f) };
  }
  const p = S.draft.prep;
  return p.state === "preparing" && p.runId === runId ? { d: S.draft, patch: setDraft } : null;
}
/** which draft the page shows now (an async landing checks it is still the one it was asked for) */
const viewKey = (): string => (S.bulk ? `${S.bulk.handoff}#${S.view ?? ""}` : `single:${S.user ?? ""}`);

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
  // round 11 (SR4): a bulk's ★ defaults are its shared slots (every reel reads them while it has no pictures of its own)
  if (S.bulk) {
    const c = characterOf(S.bulk.shared.characterId);
    if (!c || Object.keys(S.bulk.shared.picks).length) return;
    patchBulk((b) => bulkRediffOf(b, { ...b.shared, picks: defaultPicks(c, WAN().model) }, c));
    return;
  }
  const d = S.draft;
  const c = characterOf(d.characterId);
  if (!c || Object.keys(d.picks).length) return;
  const m = studioModelOf(d.model) ?? STUDIO_MODELS[0];
  setDraft((x) => ({ ...x, picks: defaultPicks(c, m.model) }));
}

/** a reel → our copy → the clip (the hand-off, the picker's Trending tab) */
async function bringReel(reelId: string): Promise<void> {
  set((s) => ({ ...s, clipBusy: reelId, clipError: null }));
  const at = viewKey();
  const r = await postJson<{ reel_id: string; url: string; seconds: number; handle: string; network: string; poster: string | null }>("/api/studio/clip", { reel_id: reelId }).catch(
    (e: unknown) => ({ status: 0, body: { error: e instanceof Error ? e.message : String(e) } as never }),
  );
  if (S.clipBusy !== reelId) return;
  // round 11 (SR4): the page moved to another draft / reel meanwhile — the clip was for the one it left
  if (viewKey() !== at) return set((s) => ({ ...s, clipBusy: null }));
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
    // round 11: the other mode's waiting save lands under ITS key first (a hop wan ↔ seedance inside the 250 ms)
    flushSave();
    // round 11 (SR4): the Wan key holds a single draft or a bulk
    const got = loadAny(user);
    S = { ...S, user, bulk: got.bulk, view: null, draft: got.bulk ? viewDraftOf(got.bulk, null) : (got.draft ?? emptyDraft()) };
  }
  loadCharacters();
  const p = readStudioParams(search);
  // round 11 (SR4 — BRIEF decision 4): `?reels=<two or more>` = the bulk (the same reels and For again keep it); a single
  // hand-off (`?reel=`, `?from=`) replaces a bulk — and the bulk replaces a single draft — as Start over would
  const bulkIds = !user.endsWith(SEEDANCE_USER) && !p.from && p.reels && p.reels.length >= 2 ? p.reels : null;
  if (bulkIds) {
    if (S.bulk?.handoff !== bulkHandoffOf(bulkIds, p.for)) startBulk(bulkIds, p.for, p.src ?? null);
  } else if (S.bulk && (p.from || p.reel)) dropBulk();
  if (S.bulk) {
    openReel(p.open ? p.open - 1 : null);
    resumeBulk();
    for (const r of S.session) if (r.status === "running") watch(r.runId);
    if (S.draft.runId && !S.session.some((r) => r.runId === S.draft.runId)) void adopt(S.draft.runId);
    return;
  }
  // OS1: ?from=<row | run> — the draft built from what the row sent (nothing prepared, nothing spent)
  const fromKey = p.from ? `from:${p.from}` : null;
  const key = !fromKey && p.reel ? `${p.reel}|${p.for ?? ""}` : null;
  if (fromKey) {
    if (fromKey !== S.draft.handoff) {
      const old = S.draft.prepared;
      if (old && !old.cancelled) cancelQuietly(old.runId);
      setDraft(() => ({ ...emptyDraft("wan"), handoff: fromKey }));
      set((s) => ({ ...s, askCharacter: false, clipBusy: null, clipError: null, opening: p.from!, openError: null }));
      void openFrom(p.from!, fromKey);
    } else emit();
  } else if (key && key !== S.draft.handoff) {
    // a new hand-off: a fresh draft (the model stays); a prepared run the old draft left paused is cancelled
    const old = S.draft.prepared;
    if (old && !old.cancelled) cancelQuietly(old.runId);
    setDraft((x) => ({ ...emptyDraft(x.model), characterId: p.for, handoff: key }));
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
    ...x, model: "wan", clip: { ...r.clip, poster: posterUrlOf(r.clip.url) }, characterId: r.characterId, picks: r.picks, pics: null, simple: false, outfit: { mode: studioOutfitModeOf(r.outfit.mode), byHand: r.outfit.byHand }, note: r.note, props: r.props, herExtras: r.herExtras,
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
  // round 11: switching her ticks the new one's ★ defaults (the grid reads them from the slots until a tile is clicked);
  // round 12 (a bulk): the outfit is a reel's own Library picture, not hers — it stays
  setDraft((x) => ({ ...x, characterId: id, picks: c ? defaultPicks(c, m.model) : {}, pics: null, outfit: S.bulk ? x.outfit : { mode: null, byHand: null }, herExtras: [] }));
  set((s) => ({ ...s, askCharacter: false }));
}
// ── round 11 (SR2): her pictures as one grid of ticks (Wan) ────────────────────────────────────────────────────────
/** Wan's grid now: the draft's ticks, else her slots + her extras (her ★ defaults, a draft from before round 11, Reuse,
 *  Open in the Studio) */
export function herPicksOf(d: VideoDraft): HerPicks {
  return d.pics ?? herPicksFromSlots(characterOf(d.characterId), d.picks, d.herExtras);
}
/** the numbering and the payload of Wan's grid now (studioView.herNumberingOf) — the inputs pane, Prepare, Run */
export function wanNumberingOf(d: VideoDraft): HerNumbering {
  return herNumberingOf(characterOf(d.characterId), herPicksOf(d), { outfit: !!outfitChoiceOf(d).url, background: !!d.background, props: d.props.length });
}
const notAdded = () => toast({ kind: "err", title: "Not added", detail: STUDIO_COPY.refsFull });
/** the props her extras share the 6 with: the draft's — round 12, a bulk's left pane: the most any reel in has of its own */
const propsBesideOf = (d: VideoDraft): number => {
  const b = S.bulk;
  if (!b || S.view !== null) return d.props.length;
  return b.reels.reduce((m, r, i) => (r.out ? m : Math.max(m, bulkEffectiveOf(b, i).props.length)), 0);
};
/** a tile clicked: out, or in while the extras and the props fit in 6 (else the toast says why) */
export function toggleHerPicture(key: string): void {
  const d = S.draft;
  const c = characterOf(d.characterId);
  if (!c) return;
  const r = toggledHerPicks(c, herPicksOf(d), key, propsBesideOf(d));
  if (r.refused) return notAdded();
  setDraft((x) => ({ ...x, pics: r.pics }));
}
function addHerPicture(p: AddedPic): void {
  const d = S.draft;
  const c = characterOf(d.characterId);
  if (!c) return;
  const r = withAddedPic(c, herPicksOf(d), p, propsBesideOf(d));
  if (r.refused) return notAdded();
  setDraft((x) => ({ ...x, pics: r.pics }));
}
/** the grid's add tile → the Library (any picture; it rides as an extra) */
export function herPictureFromLibrary(): void {
  const c = characterOf(S.draft.characterId);
  openLibrary({ for: c?.name ?? STUDIO_COPY.character, current: null, none: false, onPick: (item) => item && addHerPicture({ url: item.url, name: displayNameOf(item), kind: EXTRA_ROLE }) });
}
/** the grid's add tile → an upload (a picture; it rides as an extra) */
export function herPictureUpload(file: File): void {
  if (!file.type.startsWith("image/")) return toast({ kind: "err", title: "Not added", detail: `${file.name}: a picture file` });
  uploadFile(file)
    .then((url) => addHerPicture({ url, name: file.name, kind: EXTRA_ROLE }))
    .catch((e: unknown) => toast({ kind: "err", title: "Not added", detail: `${file.name}: ${e instanceof Error ? e.message : String(e)}` }));
}
/** round 11 (the brief's SR1 §2 contract): the mode IS the model — VideoMode's `model` prop; a draft holding the other
 *  model (a fresh /studio/seedance draft starts as Wan's emptyDraft; a draft from before round 11 left on Seedance) is
 *  switched to it the way the old Model switch did (its pictures kept) */
export function lockModel(k: StudioKey): void {
  if (S.draft.model !== k) setModel(k);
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
// (ST4's setSound went with VT2, 2026-10-25: the stage's speaker is the app's one mute — src/lib/ui/volume.ts)
/** ST4: Simple prompt — the script's text (studioView.simplePromptOf) into the editor as a typed prompt: no prepared
 *  line, no marks. A paused preparation goes (cancelled — it never paid anything), as a new Prepare does. Wan only. */
export function simplePrompt(): void {
  const d = S.draft;
  const m = studioModelOf(d.model) ?? STUDIO_MODELS[0];
  const c = characterOf(d.characterId);
  if (!c || d.prep.state === "preparing" || runningNow()) return;
  // round 11: Wan's places are the grid's (the first ticked face, body, expressions)
  const picks = m.key === "wan" ? picksOfNumbering(wanNumberingOf(d)) : d.picks;
  const text = simplePromptOf({ model: m, name: c.name, gender: c.gender, picks, outfit: !!outfitChoiceOf(d).url, background: !!d.background, note: d.note });
  if (!text) return;
  if (d.prepared && !d.prepared.cancelled) cancelQuietly(d.prepared.runId);
  setDraft((x) => ({ ...x, prompt: text, prepared: null, prep: { state: "idle" }, simple: true }));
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
/** her ★ default outfit (the server embeds default_outfit_id's item), null = none */
export function defaultOutfitOf(c: CharacterWithAssets | null): OutfitLike | null {
  return c?.default_outfit ? { id: c.default_outfit.id, url: c.default_outfit.url, name: displayNameOf(c.default_outfit) } : null;
}
/** the outfit as worn now (AN1: copyModel.outfitNowOf — the default rule until a mode is chosen) */
export const outfitNow = (d: VideoDraft) => outfitNowOf(d.outfit.mode, d.outfit.byHand, defaultOutfitOf(characterOf(d.characterId)));
/** round 11 (CHANGES §3.4): the row's × — no outfit picture */
export const outfitNone = (): void => setOutfitMode("none");
export function setOutfitMode(mode: StudioOutfitMode): void {
  // Pick… with nothing to wear (no outfit picked by hand, no ★ default of hers) → the Library
  if (mode === "pick" && !S.draft.outfit.byHand && !defaultOutfitOf(characterOf(S.draft.characterId))) {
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
    current: outfitNow(S.draft).outfit?.id ?? null,
    onPick: (item) =>
      item
        ? setDraft((x) => ({ ...x, outfit: { mode: "pick", byHand: { id: item.id, url: item.url, name: displayNameOf(item) } } }))
        : setDraft((x) => ({ ...x, outfit: { ...x.outfit, mode: "none" } })), // None in the Library = no outfit picture (round 11: one state)
  });
}
/** the outfit the slot holds now (AN1: her ★ default outfit until another mode is chosen, else None; Pick… = the Library
 *  outfit — her ★ default when none was picked by hand; round 11: "none" = no outfit picture) */
export function outfitChoiceOf(d: VideoDraft): OutfitChoice {
  const n = outfitNow(d);
  return { mode: n.mode, id: n.outfit?.id ?? null, url: n.outfit?.url ?? null };
}
export function setVoice(file: File): void {
  if (file.size > 3 * 1024 * 1024) return toast({ kind: "err", title: "Not added", detail: `${file.name}: a voice sample is at most 3 MB` });
  const r = new FileReader();
  r.onload = () => typeof r.result === "string" && setDraft((x) => ({ ...x, voice: { url: r.result as string, name: file.name } }));
  r.readAsDataURL(file);
}
export const clearVoice = () => setDraft((x) => ({ ...x, voice: null }));

// ── the props and the background (ST3 scope extension — Wan only) ─────────────────────────────────────────────────
/** the extras that share the 6 with the props: Wan's grid's (round 11), else her extras toggled on */
const extrasCountOf = (d: VideoDraft): number => (d.model === "wan" ? wanNumberingOf(d).extras.length : d.herExtras.length);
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
      setDraft((x) => ({ ...x, props: withProp(x.props, { url: item.url, label: propLabelOf(name), name }, extrasCountOf(x)) }));
    },
  });
}
export function propUpload(file: File): void {
  if (!file.type.startsWith("image/")) return toast({ kind: "err", title: "Not added", detail: `${file.name}: a prop is a picture file` });
  uploadFile(file)
    .then((url) => setDraft((x) => ({ ...x, props: withProp(x.props, { url, label: propLabelOf(file.name), name: file.name }, extrasCountOf(x)) })))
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
/** the named steps of a preparation, read while the page shows it (round 11: the draft or the bulk's reel that owns it —
 *  one at a time, the one on the screen) */
function pollSteps(runId: string, m: StudioModel): void {
  if (stepsTimer) clearInterval(stepsTimer);
  const t = setInterval(async () => {
    const o = prepOwner(runId);
    if (!o) {
      clearInterval(t);
      if (stepsTimer === t) stepsTimer = null;
      return;
    }
    // the prepare route's steps read: an empty list (not a 404) until the run's row exists
    const v = await getJson<{ steps?: { key: string; title: string; status: string }[] }>(`/api/studio/prepare?run=${encodeURIComponent(runId)}&steps=1`).catch(() => null);
    if (!v || v.status !== 200 || !Array.isArray(v.body.steps) || !v.body.steps.length) return;
    const steps = v.body.steps;
    prepOwner(runId)?.patch((x) => (x.prep.state === "preparing" && x.prep.runId === runId ? { ...x, prep: { ...x.prep, steps: prepStepsOf(m, steps) } } : x));
  }, STEPS_MS);
  stepsTimer = t;
}
/** the answer → the prompt, the prepared block. Round 11 (SR4): a bulk reel keeps its settings (the left pane's, or its
 *  own) — Prepare sends none, so its answer's are the workflow's defaults */
function landPrepared(id: string, a: PrepareAnswer, m: StudioModel, asked: { clip: string; outfitSig: string; picsSig?: string }): void {
  const text = typeof a.inputs.prompt === "string" ? a.inputs.prompt : "";
  const keep = !!S.bulk;
  prepOwner(id)?.patch((x) => {
    const settings = keep ? { ...x.settings[m.key] } : settingsFromPrepared(m, x.settings[m.key], a.inputs);
    return {
      ...x,
      prompt: text,
      prep: { state: "idle" },
      prepared: { runId: a.run_id, model: m.key, text, cost: a.prepared.cost_usd, notes: a.notes, clipUsed: a.clip, clipAsked: asked.clip, outfitSig: asked.outfitSig, ...(asked.picsSig !== undefined ? { picsSig: asked.picsSig } : {}), settings },
      settings: { ...x.settings, [m.key]: settings },
    };
  });
}
/** `id` = the run the page chose (the owner's key); `runId` = the one the answer names (the status block's link) */
function failPrepare(id: string, runId: string | null, words: string): void {
  prepOwner(id)?.patch((x) => ({ ...x, prep: { state: "failed", words, runId } }));
}
/** a preparation still running when the page went away (or past the POST's wait): its answer by the GET (one loop per run) */
const following = new Set<string>();
async function follow(runId: string, key: StudioKey, steps = true): Promise<void> {
  if (following.has(runId)) return;
  following.add(runId);
  const m = studioModelOf(key) ?? STUDIO_MODELS[0];
  if (steps) pollSteps(runId, m);
  try {
    for (let n = 0; n < 60; n++) {
      const o = prepOwner(runId);
      if (!o) return;
      const r = await getJson<PrepareAnswer & { status: string }>(`/api/studio/prepare?run=${encodeURIComponent(runId)}`).catch(() => null);
      const now = prepOwner(runId);
      if (!now) return;
      const d = now.d;
      if (r && r.status === 200 && r.body.inputs) return landPrepared(runId, r.body, m, { clip: d.clip?.url ?? "", outfitSig: outfitSigOf(outfitChoiceOf(d)), ...(m.key === "wan" ? { picsSig: picsSigOf(wanNumberingOf(d)) } : {}) });
      if (r && r.status !== 202 && r.status !== 200) return failPrepare(runId, runId, r.body.error ?? `HTTP ${r.status}`);
      await sleep(POLL_MS);
    }
  } finally {
    following.delete(runId);
  }
}
export function prepare(): void {
  // round 11 (SR4): on a bulk reel's screen, that reel's Prepare (its own inputs over the shared ones)
  if (S.bulk) {
    if (S.view !== null) void prepareReel(S.view, true)?.();
    return;
  }
  if (runningNow()) return;
  void prepareDraft(S.draft, setDraft, true)?.();
}
/** Prepare on a draft (the single, or a bulk reel's view): marks it preparing NOW (its run id chosen here) and returns the
 *  call — sent at once by the single, three at a time by Prepare all; null = nothing to prepare (no clip, no her, no
 *  face, preparing already) */
function prepareDraft(d: VideoDraft, patch: (f: (d: VideoDraft) => VideoDraft) => void, steps: boolean): (() => Promise<void>) | null {
  const m = studioModelOf(d.model) ?? STUDIO_MODELS[0];
  if (!d.clip || !d.characterId || d.prep.state === "preparing") return null;
  // round 11 (SR2): Wan's pictures are the grid's — no face ticked, nothing is prepared (the red line says why)
  const n = m.key === "wan" ? wanNumberingOf(d) : null;
  if (n?.noFace) return null;
  const id = uuid();
  const outfit = outfitChoiceOf(d);
  const asked = { clip: d.clip.url, outfitSig: outfitSigOf(outfit), ...(n ? { picsSig: picsSigOf(n) } : {}) };
  // a preparation made before goes (it never paid anything; the new one replaces it)
  if (d.prepared && !d.prepared.cancelled) cancelQuietly(d.prepared.runId);
  patch((x) => ({ ...x, prep: { state: "preparing", runId: id, model: m.key, steps: prepStepsOf(m, null) }, prepared: x.prepared ? { ...x.prepared, cancelled: true } : null, opened: null, simple: false }));
  if (steps) pollSteps(id, m);
  const body = prepareBodyOf(m, {
    clip: d.clip.url, characterId: d.characterId, picks: n ? picksOfNumbering(n) : d.picks, outfitId: outfit.id ?? outfit.url ?? null,
    voice: m.key === "seedance" ? (d.voice?.url ?? null) : null, note: d.note, id,
    props: d.props, backgroundId: d.background?.id ?? null, herExtras: n ? herExtrasOfNumbering(n) : d.herExtras, ...(n?.extraProps.length ? { extraProps: n.extraProps } : {}),
  });
  return async () => {
    try {
      // a preparation dropped before its turn (Start over, the reel left out) is not sent
      if (!prepOwner(id)) return;
      const r = await postJson<PrepareAnswer & { status: string; pending?: boolean }>("/api/studio/prepare", body);
      if (r.status === 200 && r.body.inputs) return landPrepared(id, r.body, m, asked);
      if (r.status === 202) return void follow(id, m.key, steps);
      failPrepare(id, (r.body as { run_id?: string }).run_id ?? null, r.body.error ?? `HTTP ${r.status}`);
    } catch (e) {
      failPrepare(id, null, e instanceof Error ? e.message : String(e));
    }
  };
}

// ── Run (§4.5) ───────────────────────────────────────────────────────────────────────────────────────────────────
const runningNow = () => (S.bulk ? S.view !== null && S.bulk.reels[S.view]?.run?.status === "running" : S.session.some((r) => r.status === "running" && r.runId === S.draft.runId));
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
  // round 11 (SR4): on a bulk reel's screen, Run runs that reel only (▶'s run) and its row follows
  if (S.bulk) {
    if (S.view !== null) await bulkRunOne(S.view);
    return;
  }
  const d = S.draft;
  const m = studioModelOf(d.model) ?? STUDIO_MODELS[0];
  const c = characterOf(d.characterId);
  if (!d.clip || !c || !d.prompt.trim() || runningNow() || d.prep.state === "preparing") return;
  // round 11 (SR2): Wan's pictures are the grid's (the first ticked face is required)
  const n = m.key === "wan" ? wanNumberingOf(d) : null;
  if (n?.noFace) return;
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
      {
        model: m, clip, characterId: c.id, picks: n ? picksOfNumbering(n) : d.picks, outfit: outfitChoiceOf(d), note: d.note, prompt: d.prompt, settings: st, voice: d.voice?.url ?? null,
        props: d.props, background: d.background, herExtras: n ? herExtrasOfNumbering(n) : d.herExtras, ...(n?.extraProps.length ? { extraProps: n.extraProps } : {}),
      },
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
    outfitId === null ? { mode: "none", byHand: null } : typeof outfitId === "string" ? { mode: "pick", byHand: { id: outfitId, url: typeof ofit?.url === "string" ? ofit.url : "", name: typeof ofit?.name === "string" ? ofit.name : STUDIO_COPY.outfit } } : { mode: null, byHand: null };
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
    // round 11: the grid reads the run's places + her extras (pics null)
    pics: null,
    simple: false,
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

// ── round 11 (SR4): the bulk's own actions (CHANGES §5.7; BRIEF decision 9) ──────────────────────────────────────────
/** the draft that was there goes (Start over semantics — a new hand-off, Start over): its paused prepared run(s) and a
 *  preparation in flight are cancelled (nothing of them was ever paid) */
function cancelDraftRuns(): void {
  const all = S.bulk ? S.bulk.reels : [S.draft];
  for (const r of all) {
    if (r.prepared && !r.prepared.cancelled) cancelQuietly(r.prepared.runId);
    if (r.prep.state === "preparing") cancelQuietly(r.prep.runId);
  }
}
/** `?reels=<ids>&for=&src=` → a fresh bulk in the Wan key (the single draft that was there goes) */
function startBulk(ids: readonly string[], forId: string | null, src: ReelsSource | null): void {
  cancelDraftRuns();
  const bulk = newBulkOf(ids, forId, src);
  S = { ...S, bulk, view: null, draft: viewDraftOf(bulk, null), askCharacter: !forId, clipBusy: null, clipError: null, opening: null, openError: null };
  fillPicks();
  save();
}
/** a single hand-off replaces the bulk */
function dropBulk(): void {
  cancelDraftRuns();
  S = { ...S, bulk: null, view: null, draft: emptyDraft("wan") };
  save();
}
/** the address's `?open=` → the reel on the single screen (null = the table) */
function openReel(view: number | null): void {
  const b = S.bulk;
  if (!b) return;
  const v = view !== null && view >= 0 && view < b.reels.length ? view : null;
  if (S.view !== v) {
    S = withStage({ ...S, view: v, draft: viewDraftOf(b, v) });
    const r = v === null ? null : b.reels[v];
    if (r?.prep.state === "preparing") pollSteps(r.prep.runId, WAN());
  }
  emit();
}
/** after a load / a hand-off: the clips still to copy, the preparations to follow, the runs to poll */
function resumeBulk(): void {
  const b = S.bulk;
  if (!b) return;
  void bringBulkClips();
  for (const r of b.reels) if (r.prep.state === "preparing") void follow(r.prep.runId, "wan", false);
  if (b.reels.some((r) => r.run && (r.run.status === "running" || (r.run.status === "done" && !r.run.genId)))) ensureBulkPoll();
}
/** §5.1 the reels' clips: our copy of each (POST /api/studio/clip — nothing spent), 3 at once; a clip over 14 s is
 *  trimmed at Prepare / Run, on the server, as a copy (never here) */
const clipping = new Set<string>();
async function bringBulkClips(): Promise<void> {
  const b = S.bulk;
  if (!b) return;
  const todo = b.reels.filter((r) => !r.clip && !r.clipError && !clipping.has(`${b.handoff}#${r.id}`));
  if (!todo.length) return;
  for (const r of todo) clipping.add(`${b.handoff}#${r.id}`);
  const at = (id: string) => (S.bulk?.handoff === b.handoff ? S.bulk.reels.findIndex((x) => x.id === id) : -1);
  await inLanes(todo, 3, async (r) => {
    const a = await postJson<{ reel_id: string; url: string; seconds: number; handle: string; network: string; poster: string | null }>("/api/studio/clip", { reel_id: r.id }).catch(
      (e: unknown) => ({ status: 0, body: { error: e instanceof Error ? e.message : String(e) } as never }),
    );
    clipping.delete(`${b.handoff}#${r.id}`);
    const i = at(r.id);
    if (i < 0) return;
    if (a.status !== 200 || !a.body.url) return patchReel(i, (y) => ({ ...y, clipError: a.body.error ?? `HTTP ${a.status}` }));
    const x = a.body;
    patchReel(i, (y) => ({ ...y, clipError: null, clip: { url: x.url, seconds: x.seconds || 0, poster: x.poster ?? posterUrlOf(x.url), source: "trending", reelId: x.reel_id, handle: x.handle, network: x.network } }));
    if (!(x.seconds > 0)) {
      const sec = await probeSeconds(x.url);
      const j = at(r.id);
      if (j >= 0) patchReel(j, (y) => (y.clip?.url === x.url ? { ...y, clip: { ...y.clip, seconds: sec } } : y));
    }
  });
}
/** a reel that can be prepared / written now (not run, not running, not preparing, its clip in; round 12: or stale) */
const PREPARABLE = new Set(["waiting", "unprepared", "prepared", "typed", "stale"]);
const busyBulk = (b: BulkDraft): boolean => b.reels.some((r) => !r.out && (bulkStateOf(r) === "preparing" || bulkStateOf(r) === "running"));
/** one reel's Prepare (its own inputs over the shared ones): marked now, its call returned (null = nothing to send) */
function prepareReel(i: number, steps: boolean): (() => Promise<void>) | null {
  const r = S.bulk?.reels[i];
  if (!r || r.out) return null;
  if (r.run) {
    if (r.run.status !== "failed") return null;
    // a failed run's reel can be prepared again
    patchReel(i, (x) => ({ ...x, run: null }));
  }
  return prepareDraft(viewDraftOf(S.bulk!, i), (f) => patchReelDraft(i, f), steps);
}
/** §5.7 Prepare all (again): one paused prepared run per reel in (≈ $0.01 each, the app's), sent 3 at a time; each stays
 *  paused until it runs, Start over, or Prepare all again */
export function bulkPrepareAll(): void {
  const b = S.bulk;
  const c = characterOf(b?.shared.characterId ?? null);
  if (!b || !c || busyBulk(b) || bulkNumberingOf(b, null, c).noFace) return;
  const sends = b.reels.map((r, i) => (PREPARABLE.has(bulkStateOf(r)) ? prepareReel(i, false) : null)).filter((f): f is () => Promise<void> => !!f);
  void inLanes(sends, 3, (f) => f());
}
/** Simple prompts: the script's prompt per reel (no model, nothing paid); a paused prepared run goes */
export function bulkSimplePrompts(): void {
  const b = S.bulk;
  const c = characterOf(b?.shared.characterId ?? null);
  if (!b || !c || busyBulk(b)) return;
  patchBulk((x) => ({
    ...x,
    reels: x.reels.map((r, i) => {
      if (!PREPARABLE.has(bulkStateOf(r)) || bulkNumberingOf(x, i, c).noFace) return r;
      const text = bulkSimplePromptOf(x, i, { c });
      if (!text) return r;
      if (r.prepared && !r.prepared.cancelled) cancelQuietly(r.prepared.runId);
      return { ...r, prompt: text, prepared: null, prep: { state: "idle" }, simple: true, stale: false };
    }),
  }));
}
export const bulkTick = (i: number): void => patchReel(i, (r) => ({ ...r, ticked: !r.ticked }));
/** the header's checkbox: `idx` = the reels that can be ticked (all of them), or none */
export const bulkTickAll = (idx: readonly number[]): void => patchBulk((b) => ({ ...b, reels: b.reels.map((r, i) => ({ ...r, ticked: idx.includes(i) })) }));
/** × Leave this reel out / Put back (its paused prepared run is kept until it runs, Start over or Prepare all again) */
export const bulkSetOut = (i: number, out: boolean): void => patchReel(i, (r) => ({ ...r, out, ticked: false }));
// ── round 12 (SR5 — CHANGES §2.3, §2.4; BRIEF F3): a reel's own pictures, on its row ─────────────────────────────────
// `+ Outfit` / `+ Picture` / × patch THAT reel (never the view on screen): through its view, as its own screen does
// (patchReelDraft → absorb — its own over the shared — then bulkStaleOf). The Library sheet is the single screen's; Upload
// is the sheet's own. Hidden (and refused here) while the reel prepares, runs or has run, and on a left-out reel.
const EDITABLE_OFF = new Set(["out", "preparing", "running", "done"]);
/** the reel the Library was opened for, found again when it answers (the same bulk; by its id) */
function reelAt(at: { handoff: string; id: string; i: number }): number {
  const b = S.bulk;
  if (!b || b.handoff !== at.handoff) return -1;
  const i = b.reels[at.i]?.id === at.id ? at.i : b.reels.findIndex((r) => r.id === at.id);
  return i >= 0 && !EDITABLE_OFF.has(bulkStateOf(b.reels[i])) ? i : -1;
}
function editableAt(i: number): { handoff: string; id: string; i: number } | null {
  const r = S.bulk?.reels[i];
  return S.bulk && r && !EDITABLE_OFF.has(bulkStateOf(r)) ? { handoff: S.bulk.handoff, id: r.id, i } : null;
}
const patchReelAt = (at: { handoff: string; id: string; i: number }, f: (d: VideoDraft) => VideoDraft): void => {
  const i = reelAt(at);
  if (i >= 0) patchReelDraft(i, f);
};
/** `+ Outfit` → the Library on its outfits, for her: the pick is this reel's outfit; None = no outfit picture */
export function bulkOutfitFromLibrary(i: number): void {
  const at = editableAt(i);
  if (!at || !S.bulk) return;
  const c = characterOf(S.bulk.shared.characterId);
  openLibrary({
    for: c?.name ?? STUDIO_COPY.outfit,
    folder: "outfits",
    current: bulkOutfitOf(bulkEffectiveOf(S.bulk, i).outfit)?.id ?? null,
    onPick: (item) => patchReelAt(at, (d) => ({ ...d, outfit: item ? { mode: "pick", byHand: { id: item.id, url: item.url, name: displayNameOf(item) } } : { mode: "none", byHand: null } })),
  });
}
/** `+ Picture` → the Library over everything: a background (while the reel has none) is its background; anything else a
 *  prop by URL, labelled with its name (in the room the 6 leave — her extras and its props) */
export function bulkPictureFromLibrary(i: number): void {
  const at = editableAt(i);
  if (!at) return;
  openLibrary({
    for: BULK_COPY.pictureFor,
    current: null,
    none: false,
    onPick: (item) => {
      if (!item) return;
      const name = displayNameOf(item);
      patchReelAt(at, (d) =>
        item.kind === "background" && !d.background
          ? { ...d, background: { id: item.id, url: item.url, name } }
          : { ...d, props: withProp(d.props, { url: item.url, label: propLabelOf(name), name }, extrasCountOf(d)) },
      );
    },
  });
}
/** × on its outfit: no outfit picture for this reel */
export function bulkRemoveOutfit(i: number): void {
  const at = editableAt(i);
  if (at) patchReelAt(at, (d) => ({ ...d, outfit: { mode: "none", byHand: null } }));
}
/** × on one of its other pictures (`bg`, `prop:<k>` — studioView.bulkRefGroupsOf's keys) */
export function bulkRemovePicture(i: number, key: string): void {
  const at = editableAt(i);
  if (!at) return;
  if (key === "outfit") return bulkRemoveOutfit(i);
  if (key === "bg") return patchReelAt(at, (d) => ({ ...d, background: null }));
  const k = /^prop:(\d+)$/.exec(key);
  if (k) patchReelAt(at, (d) => ({ ...d, props: d.props.filter((_, j) => j !== Number(k[1])) }));
}
/** the clip a reel's run sends: the trimmed copy its preparation measured, else its clip — trimmed first on the server
 *  when over 14 s (/api/video/trim, a copy; Measure refuses a longer clip) */
async function reelClipFor(r: BulkReel): Promise<string> {
  const p = r.prepared;
  const url = r.clip!.url;
  if (p && !p.cancelled && p.model === "wan" && p.clipAsked === url && p.clipUsed) return p.clipUsed;
  return isOverCap(WAN(), r.clip!.seconds) ? trimClip(url, WAN().cap) : url;
}
const runningRun = (o: Pick<BulkRun, "runId" | "batchId" | "item" | "alone">): BulkRun => ({ ...o, status: "running", startedAt: Date.now(), video: null, genId: null, error: null, usd: 0 });
/** the reels that went: their paused prepared runs are cancelled (their prompts are what was sent) */
function cancelPreparedOf(idx: readonly number[]): void {
  const b = S.bulk;
  if (!b) return;
  for (const i of idx) {
    const p = b.reels[i]?.prepared;
    if (p && !p.cancelled) cancelQuietly(p.runId);
  }
  patchBulk((x) => ({ ...x, reels: x.reels.map((r, i) => (idx.includes(i) && r.prepared && !r.prepared.cancelled ? { ...r, prepared: { ...r.prepared, cancelled: true } } : r)) }));
}
/** ▶ (and Run on the reel's own screen): today's single Run for that reel — ONE run of builtin:video, its prompt as written
 *  (`promptOverride`, `analyze: false`), then its paused prepared run is cancelled. A failed reel runs again this way. */
export async function bulkRunOne(i: number): Promise<void> {
  const b = S.bulk;
  const r = b?.reels[i];
  const c = characterOf(b?.shared.characterId ?? null);
  if (!b || !r || !c || r.out || !r.clip || !r.prompt.trim()) return;
  const st = bulkStateOf(r);
  // round 12 (F4): a stale reel is never run from the table (▶ hidden); on its own screen its prompt is read as it goes
  if (st !== "prepared" && st !== "typed" && st !== "failed" && !(st === "stale" && S.view === i)) return;
  if (bulkNumberingOf(b, i, c).noFace) return;
  const id = uuid();
  patchReel(i, (x) => ({ ...x, ticked: false, run: runningRun({ runId: id, batchId: null, item: null, alone: true }) }));
  try {
    const clip = await reelClipFor(r);
    const cur = S.bulk;
    if (!cur || cur.handoff !== b.handoff) return;
    const { ref, body } = runBodyOf(bulkRunSourceOf(cur, i, { c, clip }), id);
    await runWorkflow(ref, body);
  } catch (e) {
    if (S.bulk?.handoff === b.handoff) patchReel(i, (x) => (x.run?.runId === id ? { ...x, run: r.run, ...(r.stale ? { stale: true } : {}) } : x));
    set((s) => ({ ...s, session: s.session.filter((x) => x.runId !== id) }));
    toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    return;
  }
  cancelPreparedOf([i]);
  ensureBulkPoll();
}
/** Run n ticked (`alone` — they ran on their own) / Run all n / Run the other n: ONE batch of builtin:video — `items` = each
 *  reel's FULL inputs (studioView.bulkRunSourceOf → runBodyOf: the clip, the character entry, the props, the background,
 *  the note as `extra`, `promptOverride` = its prompt as written, `analyze: false`, its settings; items merge over the
 *  run's inputs in the engine), 8 at once; then each paused prepared run that went is cancelled. The children's ids are
 *  read from the batch's view (its `children`, in item order). */
export async function bulkRunBatch(idx: readonly number[], alone: boolean): Promise<void> {
  const b = S.bulk;
  const c = characterOf(b?.shared.characterId ?? null);
  if (!b || !c) return;
  const go = idx.filter((i) => {
    const r = b.reels[i];
    if (!r || r.out || !r.clip || r.run) return false;
    const st = bulkStateOf(r);
    return (st === "prepared" || st === "typed") && !bulkNumberingOf(b, i, c).noFace;
  });
  if (!go.length) return;
  const batch = uuid();
  patchBulk((x) => ({ ...x, reels: x.reels.map((r, i) => (go.includes(i) ? { ...r, ticked: false, run: runningRun({ runId: "", batchId: batch, item: go.indexOf(i), alone }) } : r)) }));
  try {
    const clips = await inLanes(go, 3, (i) => reelClipFor(b.reels[i]));
    const cur = S.bulk;
    if (!cur || cur.handoff !== b.handoff) return;
    const items = go.map((i, k) => runBodyOf(bulkRunSourceOf(cur, i, { c, clip: clips[k] }), batch).body.inputs);
    await runWorkflow(WAN().workflow, { items, concurrency: BULK_CONCURRENCY, characterId: c.id, note: BULK_COPY.runNote(go.length), id: batch });
  } catch (e) {
    if (S.bulk?.handoff === b.handoff) patchBulk((x) => ({ ...x, reels: x.reels.map((r) => (r.run?.batchId === batch ? { ...r, run: null } : r)) }));
    toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    return;
  }
  cancelPreparedOf(go);
  ensureBulkPoll();
}
/** the runs' statuses: the batches' views (their children, in item order — ids, statuses, costs) and the ▶ runs' own,
 *  every 3 s while one runs; then her versions (the generations the finished ones made) */
let bulkTimer: ReturnType<typeof setInterval> | null = null;
let bulkPolling = false;
const outputTries = new Map<string, number>();
function ensureBulkPoll(): void {
  if (bulkTimer) return;
  bulkTimer = setInterval(() => void pollBulk(), POLL_MS);
}
const runWordOf = (status: string, error: unknown): Pick<BulkRun, "status" | "error"> =>
  status === "done" ? { status: "done", error: null } : status === "failed" || status === "cancelled" ? { status: "failed", error: String(error || status) } : { status: "running", error: null };
const wantsOutput = (r: BulkReel): boolean => r.run?.status === "done" && !!r.run.runId && !r.run.genId && (outputTries.get(r.run.runId) ?? 0) < 20;
async function pollBulk(): Promise<void> {
  if (bulkPolling) return;
  const b = S.bulk;
  const live = b ? b.reels.filter((r) => r.run?.status === "running") : [];
  if (!b || (!live.length && !b.reels.some(wantsOutput))) {
    if (bulkTimer) clearInterval(bulkTimer);
    bulkTimer = null;
    return;
  }
  bulkPolling = true;
  try {
    const got = new Map<string, Partial<BulkRun>>();
    for (const batch of [...new Set(live.map((r) => r.run!.batchId).filter((x): x is string => !!x))]) {
      const v = await readView(batch).catch(() => null);
      if (!v || v.status !== 200) continue;
      const kids = Array.isArray(v.body.children) ? (v.body.children as unknown[]).filter(isObj) : [];
      for (const k of kids) {
        const cost = isObj(k.cost) ? Number(k.cost.paidUsd) || 0 : 0;
        got.set(`${batch}#${Number(k.itemIndex)}`, { runId: String(k.id ?? ""), ...runWordOf(String(k.status ?? ""), k.error), ...(cost > 0 ? { usd: cost } : {}) });
      }
      // a batch that failed before its children were made: its error on each of its reels
      if (!kids.length && (v.body.status === "failed" || v.body.status === "cancelled")) {
        for (const r of live) if (r.run!.batchId === batch) got.set(`${batch}#${r.run!.item}`, runWordOf(String(v.body.status), v.body.error));
      }
    }
    for (const r of live) {
      if (r.run!.batchId) continue;
      const v = await readView(r.run!.runId).catch(() => null);
      if (!v || v.status !== 200) continue;
      const f = fromView(v.body);
      got.set(r.run!.runId, { status: f.status ?? "running", error: f.error ?? null, ...(f.usd ? { usd: f.usd } : {}), ...(f.video ? { video: f.video } : {}) });
    }
    const keyOfRun = (x: BulkRun) => (x.batchId ? `${x.batchId}#${x.item}` : x.runId);
    if (got.size) patchBulk((x) => ({ ...x, reels: x.reels.map((r) => (r.run && got.has(keyOfRun(r.run)) ? { ...r, run: { ...r.run, ...got.get(keyOfRun(r.run)) } } : r)) }));
    const want = (S.bulk?.reels ?? []).filter(wantsOutput).map((r) => r.run!.runId);
    if (want.length) {
      for (const id of want) outputTries.set(id, (outputTries.get(id) ?? 0) + 1);
      const outs = await fetchRunOutputs(want).catch(() => ({}) as Record<string, { id: string; url: string }>);
      if (Object.keys(outs).length) patchBulk((x) => ({ ...x, reels: x.reels.map((r) => (r.run?.runId && outs[r.run.runId] ? { ...r, run: { ...r.run, video: outs[r.run.runId].url, genId: outs[r.run.runId].id } } : r)) }));
    }
  } finally {
    bulkPolling = false;
  }
}
/** Download n: her versions' rows (the generations the finished reels made — read now for any not read yet), for the set
 *  bar's download (feed/useDownloadSet: one file directly, else the zips of the originals) */
export async function bulkDownloadIds(): Promise<string[]> {
  const b = S.bulk;
  if (!b) return [];
  const need = b.reels.filter((r) => !r.out && r.run?.status === "done" && r.run.runId && !r.run.genId).map((r) => r.run!.runId);
  if (need.length) {
    const outs = await fetchRunOutputs(need).catch(() => ({}) as Record<string, { id: string; url: string }>);
    if (Object.keys(outs).length) patchBulk((x) => ({ ...x, reels: x.reels.map((r) => (r.run?.runId && outs[r.run.runId] ? { ...r, run: { ...r.run, video: outs[r.run.runId].url, genId: outs[r.run.runId].id } } : r)) }));
  }
  return (S.bulk?.reels ?? []).flatMap((r) => (!r.out && r.run?.status === "done" && r.run.genId ? [r.run.genId] : []));
}

// ── Start over (§2) ──────────────────────────────────────────────────────────────────────────────────────────────
export function startOver(): void {
  // round 11 (SR4): a bulk goes whole — every reel's paused prepared run (and a preparation in flight) is cancelled
  cancelDraftRuns();
  if (S.bulk) S = { ...S, bulk: null, view: null };
  setDraft((x) => emptyDraft(x.model));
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
  /** round 11 (SR4): the draft the page shows for a bulk's view (the shared inputs, or a reel's) */
  bulkView: viewDraftOf,
};
export type StudioStore = Store;
