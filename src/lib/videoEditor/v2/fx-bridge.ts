// Éditeur vidéo v2 — pont Retouch (fx) entre l'éditeur et le moteur fx/ (spec docs/video-fx §12.4).
//
// Code navigateur sans React. Imports statiques : le contrat (fx/types), le schéma, le
// cache des analyses, le recalage des masques (warp/motion) et le format des LUT — tous
// purs, sans MediaPipe, sans Worker, sans mediabunny. Le MOTEUR n'arrive que par
// `host.createEngine()` (import dynamique côté hôte) : l'éditeur y branche le moteur
// complet (fx/full.ts), l'aperçu Claude le cœur (fx/index.ts), dont le paquet reste léger.
//
// Une SESSION par onglet (previewFx la crée ou la remplace) :
//   - aperçu (crochet synchrone du Player) : fx du clip → analyse en mémoire (sinon mise en
//     file) → plan anti-plis (calculé 300 ms après le dernier changement, gains instantanés
//     en attendant) → masque vivant recalé → LUT → rendu WebGL2 ; échelle adaptative pendant
//     la lecture (médiane de 20 images > 22 ms : × 0,85, plancher 0,5 ; < 12 ms : × 1,1) ;
//     image à l'arrêt toujours à l'échelle 1 ; source sans CORS → host.onTainted (copie
//     locale) ; « Hold to compare » → rendu classique ;
//   - analyses : une seule à la fois, après host.backgroundReady() ; priorité export, puis
//     clip choisi (high), puis clips visibles, puis le reste ; pause entre deux images
//     pendant la lecture sur écran tactile (la lecture, elle, n'est jamais mise en pause) ;
//     abandon quand le média quitte le projet. Une analyse déjà publiée (R2) ou gardée
//     (IndexedDB) est retrouvée sans calcul, tout de suite et en parallèle ;
//   - couverture d'un (média, niveau) : média ≤ 120 s → [0, durée] ; sinon l'enveloppe des
//     plages source utilisées ± 3 s (180 s au plus, sinon « too-long ») ; la MÊME règle
//     pour l'aperçu, l'export, la file du CT et l'aperçu Claude, donc le même fichier choisi ;
//   - état par média et état de session (pastille) en instantanés stables
//     (useSyncExternalStore).
// Export (exportFx) : crochets ExportFxHooks d'export.ts — prépare analyses, plans, LUT et
// masques, attend masques exacts et échantillons de chaque image, rend en mode export, et
// ne rend JAMAIS en silence un clip retouché sans sa retouche (erreur claire sinon).

import type { MediaLayer } from "./evaluate";
import type { ExportFxHooks } from "./export";
import type { MediaItem, MediaRef, Project } from "./model";
import type { PlayerOptions } from "./player";
import type { LayerFxRequest, LayerFxResult } from "./render";
import {
  ANALYSIS_PAD_S, ANALYSIS_RANGE_MAX_S, ANALYSIS_WHOLE_MAX_S, FX_CALIBRATION, FxFatalError, FxRetryableError, fnv1a32, stableStringify,
  type AnalysisStage, type ClipFx, type FxAnalysis, type FxAnalysisLevel, type FxAnalysisState, type FxCaps, type FxClipPlan, type FxEngine,
  type FxEngineStatus, type FxLut, type FxLutHandle, type FxMediaStatus, type FxOptionalPass, type FxRenderOutcome, type FxSidecarCache,
  type LiveMask, type MaskMotion, type MediaIdentity, type SidecarNeed, type SidecarRemote,
} from "./fx/types";
import { fxActive, fxGeoHash, fxNeeds, fxStabHash, readFx } from "./fx/schema";
import { createSidecarCache, identityKey } from "./fx/cache/store";
import { maskMotion } from "./fx/warp/motion";
import { LUT_TOO_LARGE, LUT_UNREADABLE, encodeFxl, lutId, parseCube } from "./fx/gpu/lut";

/* ═══════════════════════ Hôte, types publics ═══════════════════════ */

export interface FxHost {
  createEngine(): Promise<FxEngine>;                 // éditeur : complet (fx/full.ts) ; aperçu Claude : cœur (fx/index.ts)
  identity(m: MediaRef): MediaIdentity | null;       // fxIdentity
  remote: SidecarRemote | null;
  mediaBlob?(mediaId: string): Promise<Blob>;        // absent = jamais d'analyse (aperçu Claude)
  fetchLut(id: string): Promise<Uint8Array | null>;
  uploadLut?(bytes: Uint8Array, name: string): Promise<{ id: string }>;
  backgroundReady?(): Promise<void>;
  /** Source sans CORS : l'hôte recharge le média depuis sa copie locale. Une promesse qui
   *  rend false = pas de copie locale (la retouche ne sera visible qu'à l'export). */
  onTainted?(mediaId: string): void | Promise<boolean | void>;
  redraw(): void;
  isPlaying(): boolean;
  touch: boolean;
  readOnly?: boolean;
  /** Portée du cache des analyses (l'éditeur : l'id du projet). Même portée = même cache :
   *  l'export de l'éditeur rejoint une analyse que l'aperçu calcule déjà. */
  cacheScope?: string;
  /** Projet affiché (la session se synchronise dès sa création). */
  currentProject?(): Project | null;
}
export type FxPlayerHook = NonNullable<PlayerOptions["fx"]>;
export interface FxSessionStatus { engine: FxEngineStatus | "off" | "loading"; pill: string | null }

/* ═══════════════════════ Textes (anglais, passés par t()) ═══════════════════════ */

export const FX_MSG = {
  webgl2: "Retouch needs graphics acceleration (WebGL2), which this browser refused. Turn Retouch off or use another browser.",
  engineLoad: "Retouch couldn't load. Check the connection and try again.",
  tooLong: "Body and face retouch work on up to 3 minutes of a video.",
  reset: "Graphics were reset during the export.",
  reset3: "Graphics were reset 3 times during the export. Close other tabs or export in 1080p.",
  tainted: "A clip could not be read for retouch.",
  skinModel: "Skin detection model couldn't load: used colour-based skin detection.",
  disabled: "Some retouch effects aren't supported on this device: {list}.",
  stageModels: "Loading retouch models",
  stageBody: "Analyzing the body {i}/{n}",
  stageFace: "Analyzing the face {i}/{n}",
  stagePrepare: "Preparing retouch",
  lutUnreadable: LUT_UNREADABLE,
  lutTooLarge: LUT_TOO_LARGE,
  lutUpload: "The LUT couldn't be uploaded. Check the connection and try again.",
  pillUnsupported: "Retouch can't be shown on this device",
  pillLost: "Retouch paused (graphics reset)",
  pillBody: "Analyzing the body… {n}%",
  pillFace: "Analyzing the face… {n}%",
  pillOptimizing: "Optimizing…",
  pillTainted: "Preparing retouch for this clip…",
  pillTaintFailed: "Retouch can't be previewed for this file; it will be in the export.",
  models: "Downloading the analysis models (first time only)…",
  paused: "Analysis paused while the video plays.",
  bodyFailed: "Body analysis failed. Check the connection and try again.",
  faceFailed: "Face analysis failed. Check the connection and try again.",
  noPerson: "No person found in this clip.",
  noFace: "No face found in this clip.",
  partialBody: "Legs and hips aren't in this clip: only the upper body changes.",
  unavailable: "Retouch analysis isn't available in this browser.",
} as const;

/** « …couldn't run: {reason}. Check the connection and try again. » (motif FR de i18n-messages). */
export function fxAnalysisFailed(reason: string): string {
  return `Body, face and skin retouch need a one-time analysis that couldn't run: ${reason}. Check the connection and try again.`;
}
/** « The LUT “{name}” couldn't be loaded. » (motif FR de i18n-messages). */
export function fxLutFailed(name: string): string {
  return `The LUT “${name}” couldn't be loaded.`;
}
/** Noms des passes facultatives (note de la fenêtre d'export). */
export const FX_PASS_LABEL: Record<FxOptionalPass, string> = { bloom: "Bloom", cas: "Sharpen", aberration: "Chromatic aberration" };

/** Traduit un texte du pont, y compris ceux qui portent un nombre (« Analyzing the body… 42% »,
 *  « Analyzing the face 1/2 ») : `tr` reçoit le modèle anglais du catalogue (§17). */
export function fxText(text: string | null | undefined, tr: (s: string) => string): string {
  if (!text) return "";
  let m = /^(Analyzing the (?:body|face)…) (\d+)%$/.exec(text);
  if (m) return tr(`${m[1]} {n}%`).replace("{n}", m[2]);
  m = /^(Analyzing the (?:body|face)) (\d+)\/(\d+)$/.exec(text);
  if (m) return tr(`${m[1]} {i}/{n}`).replace("{i}", m[2]).replace("{n}", m[3]);
  m = /^Some retouch effects aren't supported on this device: (.+)\.$/.exec(text);
  if (m) return tr(FX_MSG.disabled).replace("{list}", m[1]);
  return tr(text);
}

/* ═══════════════════════ Règles pures (testées) ═══════════════════════ */

/** Fin de couverture « jusqu'au bout du média » : la durée du MediaRef (lecteur) et celle du
 *  décodeur de l'analyse diffèrent parfois d'une image. */
export const FX_END_TOLERANCE_S = 0.25;
const PLAN_DEBOUNCE_MS = 300;
const LUT_RETRY_MS = 30_000;
const ENGINE_RETRY_MS = 20_000;
/** Préchauffage des masques de l'export plus long que ça : étape « Loading retouch models ». */
export const MASK_WARM_STAGE_MS = 250;
const NO_SUBJECT = 0.05;
/** Corps partiel (plan poitrine) : le poids view.partial dépasse 0,5 sur plus de 70 % des
 *  échantillons où le corps est vu (gate > 0,5) — même seuil que le verrou de plan (SPEC §6.5). Message : SPEC §14 (onglet Body). */
const PARTIAL_SHARE = 0.7;
const partialMemo = new WeakMap<FxAnalysis, boolean>();
export function fxPartialBody(an: FxAnalysis): boolean {
  let v = partialMemo.get(an);
  if (v === undefined) {
    v = false;
    const n = an.n, gate = an.level === "body" ? an.channel("gate") : null, view = gate ? an.channel("view") : null;
    if (gate && view && n > 0 && gate.length >= n && view.length >= 4 * n) {
      let seen = 0, partial = 0;
      for (let k = 0; k < n; k++) {
        if (!(gate[k] > 0.5)) continue;
        seen++;
        if (view[3 * n + k] > 0.5) partial++; // dims-major : dimension 3 = partial
      }
      v = seen > 0 && partial > PARTIAL_SHARE * seen;
    }
    partialMemo.set(an, v);
  }
  return v;
}

const LEVEL_RANK: Record<FxAnalysisLevel, number> = { face: 1, body: 2 };
/** Le plus exigeant des deux niveaux (« body » contient le visage). */
export function maxLevel(a: FxAnalysisLevel | null | undefined, b: FxAnalysisLevel | null | undefined): FxAnalysisLevel | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;
}

/** Plage source utilisée par un clip (s), poignées de transition comprises. */
export function usedRange(it: Pick<MediaItem, "inPoint" | "duration" | "speed" | "freeze" | "transition">, m: Pick<MediaRef, "kind">, prev?: { type: string; transition?: { duration: number } } | null): [number, number] {
  if (m.kind === "image") return [0, 0];
  if (it.freeze) return [it.inPoint, it.inPoint];
  const speed = Number.isFinite(it.speed) && it.speed > 0 ? it.speed : 1;
  const hIn = prev?.type === "media" && prev.transition ? prev.transition.duration : 0;
  const hOut = it.transition ? it.transition.duration : 0;
  const h = Math.max(hIn, hOut) * speed;
  return [Math.max(0, it.inPoint - h), it.inPoint + it.duration * speed + h];
}

/** Couverture d'analyse d'un média (spec §6.1) : {t0, t1}, "too-long", ou null (rien à couvrir). */
export function fxCoverage(m: Pick<MediaRef, "kind" | "duration">, ranges: readonly (readonly [number, number])[]): { t0: number; t1: number } | "too-long" | null {
  if (m.kind === "image") return { t0: 0, t1: 0 };
  const D = typeof m.duration === "number" && m.duration > 0 && Number.isFinite(m.duration) ? m.duration : 0;
  if (!D) return ranges.length ? { t0: 0, t1: 0 } : null;
  if (D <= ANALYSIS_WHOLE_MAX_S + 1e-6) return { t0: 0, t1: Math.max(0, D - FX_END_TOLERANCE_S) };
  const ok = ranges.filter((r) => Number.isFinite(r[0]) && Number.isFinite(r[1]));
  if (!ok.length) return null;
  let a = Infinity, b = -Infinity;
  for (const [x, y] of ok) { a = Math.min(a, x, y); b = Math.max(b, x, y); }
  const t0 = Math.max(0, a - ANALYSIS_PAD_S);
  const end = Math.min(D, b + ANALYSIS_PAD_S);
  if (end - t0 > ANALYSIS_RANGE_MAX_S + 1e-6) return "too-long";
  const t1 = end >= D - 1e-6 ? Math.max(t0, D - FX_END_TOLERANCE_S) : end;
  return { t0: round3(t0), t1: round3(t1) };
}
const round3 = (x: number): number => Math.round(x * 1000) / 1000;

/** Plages passées à l'analyseur : tout le média s'il fait ≤ 120 s (même si son décodeur le
 *  trouve un peu plus long), sinon les plages utilisées (il les élargit lui-même de ± 3 s). */
export function analyzerRanges(m: Pick<MediaRef, "kind" | "duration">, ranges: readonly (readonly [number, number])[]): [number, number][] | undefined {
  if (m.kind === "image") return undefined;
  const D = typeof m.duration === "number" && m.duration > 0 ? m.duration : 0;
  if (!D) return ranges.length ? ranges.map((r) => [r[0], r[1]] as [number, number]) : undefined;
  if (D <= ANALYSIS_WHOLE_MAX_S + 1e-6) return [[0, D]];
  return ranges.map((r) => [r[0], r[1]] as [number, number]);
}

export interface FxMediaUse {
  /** Niveau le plus exigeant des clips retouchés (null : aucun clip n'en demande). */
  level: FxAnalysisLevel | null;
  /** Plages des clips qui demandent une analyse. */
  ranges: [number, number][];
  /** Plages de tous les clips du média (pré-chauffage depuis un onglet). */
  anyRanges: [number, number][];
}

/** Besoins d'analyse de chaque média, d'après les clips visibles des pistes vidéo. */
export function fxMediaUses(p: Pick<Project, "tracks" | "media">): Map<string, FxMediaUse> {
  const out = new Map<string, FxMediaUse>();
  for (const tr of p.tracks ?? []) {
    if ((tr.kind !== "main" && tr.kind !== "overlay") || tr.hidden) continue;
    tr.items.forEach((it, i) => {
      if (it.type !== "media") return;
      const m = p.media?.[it.mediaId];
      if (!m || m.kind === "audio") return;
      const u = out.get(it.mediaId) ?? { level: null, ranges: [], anyRanges: [] };
      const prev = i > 0 ? tr.items[i - 1] : null;
      const range = usedRange(it, m, prev && prev.type === "media" ? prev : null);
      u.anyRanges.push(range);
      const fx = readFx(it);
      if (fx && fxActive(fx)) {
        const lv = fxNeeds(fx, { still: m.kind === "image" || it.freeze }).level;
        if (lv) { u.level = maxLevel(u.level, lv); u.ranges.push(range); }
      }
      out.set(it.mediaId, u);
    });
  }
  return out;
}

/** Médias dont la plage à analyser dépasse la limite (§6.1) : l'export s'arrêterait sur
 *  FX_MSG.tooLong. Même règle que exportFx, pour le dire AVANT de lancer l'export. */
export function fxTooLongMedia(p: Pick<Project, "tracks" | "media">): string[] {
  const out: string[] = [];
  for (const [mediaId, u] of fxMediaUses(p)) {
    const m = p.media?.[mediaId];
    if (u.level && m && fxCoverage(m, u.ranges) === "too-long") out.push(mediaId);
  }
  return out;
}

/** Une retouche qui demande l'analyse (corps, visage, peau, stabilisation) sur ce clip
 *  bloquerait-elle l'export ? Ses plages + celles des autres clips du média qui en demandent
 *  déjà dépassent la limite (§6.1). Clip introuvable ou sur une piste cachée : false. */
export function fxClipTooLong(p: Pick<Project, "tracks" | "media">, itemId: string): boolean {
  for (const tr of p.tracks ?? []) {
    if ((tr.kind !== "main" && tr.kind !== "overlay") || tr.hidden) continue;
    const i = tr.items.findIndex((it) => it.id === itemId);
    if (i < 0) continue;
    const it = tr.items[i];
    if (it.type !== "media") return false;
    const m = p.media?.[it.mediaId];
    if (!m || m.kind !== "video") return false;
    const prev = i > 0 ? tr.items[i - 1] : null;
    const own = usedRange(it, m, prev && prev.type === "media" ? prev : null);
    const others = fxMediaUses(p).get(it.mediaId)?.ranges ?? [];
    return fxCoverage(m, [...others, own]) === "too-long";
  }
  return false;
}

/** Résultat d'un rendu d'export → image, null (neutre) ou erreur (spec §12.4). */
export function fxExportOutcome(r: FxRenderOutcome, o: { lutName?: string } = {}): LayerFxResult | null {
  if (r.ok) {
    if (r.warnings.includes("analysis-missing")) throw new FxFatalError(fxAnalysisFailed("the analysis doesn't cover this part of the clip"), "analysis-missing");
    if (r.warnings.includes("lut-missing")) throw new FxFatalError(fxLutFailed(o.lutName || "LUT"), "lut-missing");
    return { canvas: r.canvas, crop: r.crop };
  }
  switch (r.reason) {
    case "neutral": return null;
    case "not-ready":
    case "context-lost": throw new FxRetryableError(FX_MSG.reset, r.reason);
    case "unsupported": throw new FxFatalError(FX_MSG.webgl2, "unsupported");
    case "tainted": throw new FxFatalError(FX_MSG.tainted, "tainted");
  }
  throw new FxRetryableError(FX_MSG.reset);
}

/** Raison lisible d'un échec d'analyse (phrase anglaise, jamais de jargon technique). */
export function fxFailureReason(e: unknown): string {
  const raw = String((e as { message?: unknown } | null)?.message ?? e ?? "").trim();
  if (/fetch|network|load failed|internet/i.test(raw)) return "the network request failed";
  if (!raw || raw.length > 140 || /\b(null|undefined|token|storage)\b|[{}<>]/i.test(raw)) return "the analysis stopped";
  let r = raw.replace(/[.!\s]+$/, "");
  if (/^[A-Z][a-z]/.test(r)) r = r[0].toLowerCase() + r.slice(1);
  return r;
}

const isAbort = (e: unknown): boolean => (e as { name?: string } | null)?.name === "AbortError";
const isRetryable = (e: unknown): boolean => e instanceof FxRetryableError || (e as { name?: string } | null)?.name === "FxRetryableError";
const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

/* ═══════════════════════ État du module ═══════════════════════ */

type Phase = "resolving" | "queued" | "models" | "analyzing" | "ready" | "error" | "too-long" | "unavailable" | "cancelled";
const ACTIVE_PHASES = new Set<Phase>(["resolving", "queued", "models", "analyzing"]);
const PRIO = { normal: 0, visible: 1, high: 2, export: 3 } as const;

interface LevelRec {
  level: FxAnalysisLevel;
  key: string;
  need: SidecarNeed;
  ranges: [number, number][] | undefined;
  phase: Phase;
  progress: number;
  prio: number;
  seq: number;
  ctl: AbortController;
  an: FxAnalysis | null;
  message?: string;
}

interface MediaEntry {
  id: string;
  ref: MediaRef;
  identity: MediaIdentity | null;
  clipLevel: FxAnalysisLevel | null;
  warmLevel: FxAnalysisLevel | null;
  ranges: [number, number][];
  anyRanges: [number, number][];
  recs: Partial<Record<FxAnalysisLevel, LevelRec>>;
  /** Clips de ce média dont le plan anti-plis est en cours. */
  planPending: Set<string>;
  tainted: boolean;
  taintFailed: boolean;
}

interface Scope {
  name: string;
  cache: FxSidecarCache;
  remote: { current: SidecarRemote | null; readOnly: boolean };
  localOnly: Set<string>;
}

interface Session {
  host: FxHost;
  scope: Scope;
  project: Project | null;
  anyFx: boolean;
  media: Map<string, MediaEntry>;
  compare: boolean;
  disposed: boolean;
  running: LevelRec | null;
  paused: boolean;
  pausePoll: ReturnType<typeof setInterval> | null;
  seq: number;
  scale: number;
  timings: number[];
  lastFt: Map<string, number>;
  /** Plan voulu par élément : minuterie (300 ms), puis calcul abandonné dès qu'il est remplacé. */
  planWant: Map<string, PlanWant>;
  lutPending: Set<string>;
  /** LUT introuvables → instant de l'échec (nouvel essai 30 s plus tard). */
  lutFailed: Map<string, number>;
  taintNotified: Set<string>;
  unsubs: (() => void)[];
}

let session: Session | null = null;
let engine: FxEngine | null = null;
let engineP: Promise<FxEngine> | null = null;
let engineFailed = false;
let engineFailedAt = 0;
let engineUnsubs: (() => void)[] = [];
const scopes = new Map<string, Scope>();
const SCOPES_KEPT = 4;
const listeners = new Set<() => void>();
/** Avancement des analyses en cours, par besoin : un export qui rejoint le calcul lancé par
 *  l'aperçu (même tâche, single-flight) en affiche l'avancement. */
const jobProgress = new Map<string, { p: number; models: boolean }>();
const progressKey = (scope: string, n: SidecarNeed): string => `${scope}|${n.mediaId}|${n.level}|${Math.round(n.t0 * 1000)}-${Math.round(n.t1 * 1000)}`;
const isModelsStage = (p: number, stage: AnalysisStage): boolean => stage === "models" || (stage === "decode" && p < 0.05);
let emitQueued = false;
const motions = new WeakMap<FxAnalysis, MaskMotion>();

function emit(): void {
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => {
    emitQueued = false;
    for (const fn of [...listeners]) { try { fn(); } catch { /* un abonné ne casse pas les autres */ } }
  });
}

function redrawSession(): void {
  try { session?.host.redraw(); } catch { /* hôte */ }
}

/** Moteur de l'onglet (un seul, créé par le premier hôte qui en a besoin). */
function engineFor(host: FxHost): Promise<FxEngine> {
  if (engine) return Promise.resolve(engine);
  if (engineP) return engineP;
  const p = host.createEngine().then(
    (e) => {
      engine = e;
      engineFailed = false;
      engineUnsubs.push(e.subscribe(() => { redrawSession(); emit(); }));
      if (e.masks) engineUnsubs.push(e.masks.subscribe(() => redrawSession()));
      emit();
      return e;
    },
    (err: unknown) => {
      if (engineP === p) engineP = null;
      engineFailed = true;
      engineFailedAt = now();
      emit();
      throw err;
    },
  );
  engineP = p;
  emit();
  return p;
}

/** Cache des analyses d'une portée (un projet) : partagé par l'aperçu et l'export. */
function scopeFor(host: FxHost): Scope {
  const name = host.cacheScope ?? "default";
  let sc = scopes.get(name);
  if (sc) {
    scopes.delete(name);
    scopes.set(name, sc);
    sc.remote.current = host.remote;
    sc.remote.readOnly = !!host.readOnly;
    return sc;
  }
  const ref: Scope["remote"] = { current: host.remote, readOnly: !!host.readOnly };
  const localOnly = new Set<string>();
  const remote: SidecarRemote | null = host.remote
    ? {
        list: (mediaId) => (ref.current ? ref.current.list(mediaId) : Promise.resolve("local-only" as const)),
        put: async (mediaId, bytes) => {
          if (!ref.current) return { status: "local-only" as const };
          const r = await ref.current.put(mediaId, bytes);
          // Fichier trop gros pour le stockage partagé : gardé sur cet appareil (avertissement).
          if (r.status === "local-only" && !ref.readOnly) { localOnly.add(mediaId); emit(); }
          return r;
        },
      }
    : null;
  const cache = createSidecarCache({
    remote,
    load: async (b) => (await engineFor(host)).loadAnalysis(b),
  });
  sc = { name, cache, remote: ref, localOnly };
  cache.subscribe((mediaId) => onAnalysisChanged(sc!, mediaId));
  scopes.set(name, sc);
  while (scopes.size > SCOPES_KEPT) {
    const oldest = [...scopes.keys()].find((k) => k !== session?.scope.name);
    if (oldest === undefined) break;
    scopes.delete(oldest);
  }
  return sc;
}

/** Un autre appareil a gagné (octets adoptés) : la session lit désormais ceux-là. */
function onAnalysisChanged(sc: Scope, mediaId: string): void {
  const s = session;
  if (!s || s.scope !== sc) return;
  const e = s.media.get(mediaId);
  if (!e) return;
  for (const r of Object.values(e.recs)) {
    if (r?.phase !== "ready") continue;
    const fresh = sc.cache.peek(r.need);
    if (fresh) r.an = fresh;
  }
  redrawSession();
  emit();
}

/* ═══════════════════════ Session ═══════════════════════ */

function newSession(host: FxHost): Session {
  return {
    host, scope: scopeFor(host), project: null, anyFx: false, media: new Map(), compare: false, disposed: false,
    running: null, paused: false, pausePoll: null, seq: 0, scale: 1, timings: [], lastFt: new Map(), planWant: new Map(),
    lutPending: new Set(), lutFailed: new Map(), taintNotified: new Set(), unsubs: [],
  };
}

function disposeSession(s: Session): void {
  if (s.disposed) return;
  s.disposed = true;
  for (const e of s.media.values()) for (const r of Object.values(e.recs)) if (r && ACTIVE_PHASES.has(r.phase)) r.ctl.abort();
  for (const w of s.planWant.values()) dropPlanWant(w);
  s.planWant.clear();
  stopPausePoll(s);
  for (const u of s.unsubs) { try { u(); } catch { /* déjà fait */ } }
  s.media.clear();
  if (engine) {
    try { engine.masks?.reset(); } catch { /* rien */ }
    try { engine.trim(); } catch { /* rien */ }
  }
}

export function previewFx(host: FxHost): FxPlayerHook {
  if (session) disposeSession(session);
  const s = newSession(host);
  session = s;
  try {
    const p = host.currentProject?.();
    if (p) syncProject(s, p);
  } catch { /* projet lu plus tard (fxSyncProject) */ }
  emit();
  return (layer, req, frameTime, image) => {
    if (session !== s || s.disposed) return null;
    try {
      return previewLayer(s, layer, req, frameTime, image);
    } catch {
      // Le crochet est appelé pendant le dessin : il ne lève jamais (rendu classique).
      return null;
    }
  };
}

export function fxDisposeSession(): void {
  const s = session;
  if (!s) return;
  disposeSession(s);
  session = null;
  emit();
}

/** Lab retouch (LE2, 2026-12-05): the lightbox's quick retouch closes — the session goes, and the tab's engine is freed
 *  (its WebGL2 context, its Worker, its models); the next retouch loads a new one. The analysis caches (scopes) stay. */
export function fxReleaseEngine(): void {
  fxDisposeSession();
  for (const u of engineUnsubs) { try { u(); } catch { /* rien */ } }
  engineUnsubs = [];
  const e = engine;
  const loading = e ? null : engineP;
  engine = null;
  engineP = null;
  // Released while it was loading: freed as it arrives, unless a new retouch session is already using it.
  if (loading) void loading.then((x) => { if (!session && engine === x) fxReleaseEngine(); }, () => undefined);
  engineFailed = false;
  engineFailedAt = 0;
  if (e) { try { e.dispose(); } catch { /* déjà libéré */ } }
  emit();
}

export function fxSyncProject(project: Project): void {
  const s = session;
  if (!s || s.disposed || s.project === project) return;
  syncProject(s, project);
  emit();
}

/** Les identités des médias ont pu changer sans que le projet change (un fichier local vient
 *  d'être déposé sur R2) : elles sont relues, et les analyses locales suivent (alias). */
export function fxMediaChanged(): void {
  const s = session;
  if (!s || s.disposed || !s.project) return;
  const uses = fxMediaUses(s.project);
  for (const [id, e] of s.media) {
    const m = s.project.media?.[id];
    if (m) updateEntry(s, e, m, uses.get(id) ?? { level: null, ranges: [], anyRanges: [] });
  }
  emit();
}

function syncProject(s: Session, project: Project): void {
  s.project = project;
  const uses = fxMediaUses(project);
  s.anyFx = false;
  for (const tr of project.tracks ?? []) for (const it of tr.items) if (it.type === "media" && fxActive(readFx(it))) { s.anyFx = true; break; }
  // Médias retirés du projet : analyses abandonnées.
  for (const [id, e] of s.media) {
    if (project.media?.[id]) continue;
    for (const r of Object.values(e.recs)) if (r && ACTIVE_PHASES.has(r.phase)) r.ctl.abort();
    s.media.delete(id);
  }
  for (const [id, u] of uses) {
    const m = project.media[id];
    let e = s.media.get(id);
    if (!e && !u.level) continue;
    if (!e) e = newEntry(s, m);
    updateEntry(s, e, m, u);
    if (e.clipLevel) ensureLevel(s, e, e.clipLevel, PRIO.normal);
  }
  // Médias encore là mais plus utilisés par un clip retouché.
  for (const [id, e] of s.media) {
    if (uses.has(id)) continue;
    const m = project.media[id];
    if (m) updateEntry(s, e, m, { level: null, ranges: [], anyRanges: [] });
  }
  // « Optimizing… » : seulement pour les clips qui existent et demandent encore un plan.
  const planItems = new Set<string>();
  for (const tr of project.tracks ?? []) {
    for (const it of tr.items) {
      if (it.type !== "media") continue;
      const m = project.media?.[it.mediaId];
      const nd = fxNeeds(readFx(it), { still: m?.kind === "image" || it.freeze });
      if (nd.geometry || nd.stabilize) planItems.add(it.id);
    }
  }
  for (const e of s.media.values()) for (const id of [...e.planPending]) if (!planItems.has(id)) setPlanPending(s, e, id, false);
  for (const [id, w] of s.planWant) if (!planItems.has(id)) { dropPlanWant(w); s.planWant.delete(id); }
  if (!s.anyFx) s.scale = 1;
}

function newEntry(s: Session, m: MediaRef): MediaEntry {
  const e: MediaEntry = {
    id: m.id, ref: m, identity: safeIdentity(s.host, m), clipLevel: null, warmLevel: null, ranges: [], anyRanges: [], recs: {},
    planPending: new Set(), tainted: false, taintFailed: false,
  };
  s.media.set(m.id, e);
  return e;
}

function safeIdentity(host: FxHost, m: MediaRef): MediaIdentity | null {
  try { return host.identity(m); } catch { return null; }
}

function updateEntry(s: Session, e: MediaEntry, m: MediaRef, u: FxMediaUse): void {
  const ident = safeIdentity(s.host, m);
  // Fichier local devenu R2 (même média) : ses analyses suivent sous la nouvelle identité.
  if (e.identity && ident && identityKey(e.identity) !== identityKey(ident) && e.identity.kind === "local") {
    void s.scope.cache.alias(e.id, e.identity, ident).catch(() => undefined);
  }
  e.ref = m;
  e.identity = ident;
  e.clipLevel = u.level;
  e.ranges = u.ranges;
  e.anyRanges = u.anyRanges;
  for (const r of Object.values(e.recs)) if (r) r.need = { ...r.need, identity: ident };
}

/** Entrée d'un calque dessiné (le projet n'est peut-être pas encore synchronisé). */
function entryForLayer(s: Session, layer: MediaLayer): MediaEntry {
  const m = layer.media!;
  let e = s.media.get(m.id);
  if (!e) {
    e = newEntry(s, m);
    const r = usedRange(layer.item, m, null);
    e.ranges = [r];
    e.anyRanges = [r];
  }
  return e;
}

/** Besoin d'un (média, niveau) selon la règle de couverture ; null / "too-long". */
function needFor(e: MediaEntry, level: FxAnalysisLevel): { need: SidecarNeed; ranges: [number, number][] | undefined; key: string } | "too-long" | null {
  const ranges = e.ranges.length ? e.ranges : e.anyRanges;
  const cov = fxCoverage(e.ref, ranges);
  if (cov === null || cov === "too-long") return cov;
  const need: SidecarNeed = { mediaId: e.id, identity: e.identity, level, t0: cov.t0, t1: cov.t1 };
  return { need, ranges: analyzerRanges(e.ref, ranges), key: `${level}|${Math.round(cov.t0 * 1000)}-${Math.round(cov.t1 * 1000)}` };
}

/** Analyse utilisable tout de suite (mémoire) pour ce niveau, ou null. */
function analysisFor(s: Session, e: MediaEntry, level: FxAnalysisLevel): FxAnalysis | null {
  const n = needFor(e, level);
  if (!n || n === "too-long") return null;
  const hit = s.scope.cache.peek(n.need);
  if (hit) return hit;
  const r = e.recs[level];
  if (r?.phase === "ready" && r.an && r.key === n.key) return r.an;
  // Une analyse « body » contient les canaux du visage.
  if (level === "face") {
    const b = e.recs.body;
    if (b?.phase === "ready" && b.an) return b.an;
    const bn = needFor(e, "body");
    if (bn && bn !== "too-long") return s.scope.cache.peek(bn.need);
  }
  return null;
}

/** S'assure qu'une analyse de ce niveau existe ou est en route (sans jamais recalculer un état final). */
function ensureLevel(s: Session, e: MediaEntry, level: FxAnalysisLevel, prio: number, explicit = false): void {
  if (s.disposed) return;
  const n = needFor(e, level);
  if (n === null) return;
  if (n === "too-long") {
    const cur = e.recs[level];
    if (cur?.phase !== "too-long") {
      if (cur && ACTIVE_PHASES.has(cur.phase)) cur.ctl.abort();
      e.recs[level] = { level, key: "too-long", need: { mediaId: e.id, identity: e.identity, level, t0: 0, t1: 0 }, ranges: undefined, phase: "too-long", progress: 0, prio, seq: s.seq++, ctl: new AbortController(), an: null, message: FX_MSG.tooLong };
      emit();
    }
    return;
  }
  if (analysisFor(s, e, level)) return;
  const cur = e.recs[level];
  if (cur && cur.key === n.key) {
    if (cur.phase === "cancelled" && !explicit) return;
    if (cur.phase === "cancelled" || (explicit && (cur.phase === "error" || cur.phase === "unavailable"))) {
      // Demande explicite (onglet ouvert, Retry) après une annulation ou un échec : on relance.
    } else {
      if (prio > cur.prio) { cur.prio = prio; pump(s); }
      return;
    }
  }
  if (cur && ACTIVE_PHASES.has(cur.phase)) cur.ctl.abort();
  const rec: LevelRec = { level, key: n.key, need: n.need, ranges: n.ranges, phase: "resolving", progress: 0, prio, seq: s.seq++, ctl: new AbortController(), an: null };
  e.recs[level] = rec;
  emit();
  void resolveRec(s, e, rec);
}

const stale = (s: Session, e: MediaEntry, r: LevelRec): boolean => s.disposed || session !== s || s.media.get(e.id) !== e || e.recs[r.level] !== r || r.ctl.signal.aborted;

function finishRec(s: Session, e: MediaEntry, r: LevelRec, an: FxAnalysis): void {
  r.phase = "ready";
  r.progress = 1;
  r.an = an;
  // Le niveau « face » est satisfait par une analyse « body » arrivée entre-temps.
  if (r.level === "body") {
    const f = e.recs.face;
    if (f && (f.phase === "queued" || f.phase === "resolving")) { f.ctl.abort(); delete e.recs.face; }
  }
  redrawSession();
  emit();
}

/** Étape 1, en parallèle : mémoire → IndexedDB → stockage partagé, sans calcul. */
async function resolveRec(s: Session, e: MediaEntry, r: LevelRec): Promise<void> {
  let eng: FxEngine;
  try {
    eng = await engineFor(s.host);
  } catch {
    if (stale(s, e, r)) return;
    r.phase = "unavailable";
    r.message = FX_MSG.unavailable;
    emit();
    return;
  }
  if (stale(s, e, r)) return;
  let an: FxAnalysis | null = null;
  try {
    an = await s.scope.cache.resolve(r.need, r.ctl.signal);
  } catch (err) {
    if (isAbort(err) || stale(s, e, r)) return;
    an = null; // hors ligne : on calcule (la publication sera réessayée)
  }
  if (stale(s, e, r)) return;
  if (an) { finishRec(s, e, r, an); return; }
  if (!s.host.mediaBlob || !eng.analyzer) {
    r.phase = "unavailable";
    r.message = FX_MSG.unavailable;
    emit();
    return;
  }
  r.phase = "queued";
  emit();
  pump(s);
}

/** File de calcul : une analyse à la fois, la plus prioritaire d'abord. */
function pump(s: Session): void {
  if (s.disposed || s.running) return;
  let best: { e: MediaEntry; r: LevelRec } | null = null;
  for (const e of s.media.values()) {
    for (const r of [e.recs.body, e.recs.face]) {
      if (r?.phase !== "queued") continue;
      if (!best || r.prio > best.r.prio || (r.prio === best.r.prio && r.seq < best.r.seq)) best = { e, r };
    }
  }
  if (!best) return;
  s.running = best.r;
  void computeRec(s, best.e, best.r);
}

/** Étape 2 : calcul (cache.ensure : résout encore, calcule, enregistre, publie, adopte le gagnant). */
async function computeRec(s: Session, e: MediaEntry, r: LevelRec): Promise<void> {
  try {
    await s.host.backgroundReady?.();
    if (stale(s, e, r)) return;
    const eng = await engineFor(s.host);
    if (stale(s, e, r)) return;
    const done = analysisFor(s, e, r.level);
    if (done) { finishRec(s, e, r, done); return; }
    const analyzer = eng.analyzer;
    const blobOf = s.host.mediaBlob;
    if (!analyzer || !blobOf) { r.phase = "unavailable"; r.message = FX_MSG.unavailable; emit(); return; }
    r.phase = "models";
    r.progress = 0;
    emit();
    startPausePoll(s, eng);
    const pk = progressKey(s.scope.name, r.need);
    const an = await s.scope.cache.ensure(r.need, async (signal) => {
      const blob = await blobOf(e.id);
      try {
        return await analyzer.analyze(blob, {
          level: r.level, ranges: r.ranges, signal,
          onProgress: (p, st) => { jobProgress.set(pk, { p, models: isModelsStage(p, st) }); onRecProgress(r, p, st); },
        });
      } finally {
        jobProgress.delete(pk);
      }
    }, r.ctl.signal);
    if (stale(s, e, r)) return;
    finishRec(s, e, r, an);
  } catch (err) {
    if (e.recs[r.level] !== r || s.disposed) return;
    if (isAbort(err) || r.ctl.signal.aborted) {
      if (r.phase !== "cancelled") delete e.recs[r.level];
    } else if (codeOf(err) === "too-long") {
      r.phase = "too-long";
      r.message = FX_MSG.tooLong;
    } else {
      r.phase = "error";
      r.message = r.level === "body" ? FX_MSG.bodyFailed : FX_MSG.faceFailed;
    }
    emit();
  } finally {
    if (s.running === r) s.running = null;
    stopPausePoll(s);
    if (!s.disposed) { emit(); pump(s); }
  }
}

function onRecProgress(r: LevelRec, p: number, stage: AnalysisStage): void {
  if (!ACTIVE_PHASES.has(r.phase)) return;
  const phase: Phase = isModelsStage(p, stage) ? "models" : "analyzing";
  const q = Math.max(0, Math.min(1, Number.isFinite(p) ? p : 0));
  const changed = phase !== r.phase || Math.round(q * 100) !== Math.round(r.progress * 100);
  r.phase = phase;
  r.progress = q;
  if (changed) emit();
}

/** Écran tactile : l'analyse attend entre deux images tant que la vidéo joue. */
function startPausePoll(s: Session, eng: FxEngine): void {
  if (!s.host.touch || s.pausePoll || !eng.analyzer) return;
  const tick = (): void => {
    let want = false;
    try { want = !!s.host.isPlaying(); } catch { /* hôte */ }
    if (want === s.paused) return;
    s.paused = want;
    try { eng.analyzer?.pause(want); } catch { /* analyseur arrêté */ }
    emit();
  };
  tick();
  s.pausePoll = setInterval(tick, 250);
}

function stopPausePoll(s: Session): void {
  if (s.pausePoll) { clearInterval(s.pausePoll); s.pausePoll = null; }
  if (s.paused) {
    s.paused = false;
    try { engine?.analyzer?.pause(false); } catch { /* rien */ }
  }
}

/* ═══════════════════════ Aperçu (crochet synchrone) ═══════════════════════ */

function motionOf(an: FxAnalysis): MaskMotion {
  let m = motions.get(an);
  if (!m) { m = maskMotion(an); motions.set(an, m); }
  return m;
}

function previewLayer(s: Session, layer: MediaLayer, req: LayerFxRequest, frameTime: number, image: CanvasImageSource | null): LayerFxResult | null {
  const item = layer.item;
  const fx = readFx(item);
  if (!fx || !fxActive(fx) || s.compare) return null;
  const media = layer.media;
  if (!media || media.kind === "audio") return null;
  const eng = engine;
  if (!eng) {
    // Chargement raté (réseau) : nouvel essai 20 s plus tard, jamais en boucle.
    if (!engineFailed || now() - engineFailedAt > ENGINE_RETRY_MS) void engineFor(s.host).then(() => redrawSession(), () => undefined);
    return null;
  }
  if (eng.status === "unsupported") return null;
  const still = media.kind === "image" || item.freeze;
  const needs = fxNeeds(fx, { still });
  const e = entryForLayer(s, layer);

  // Analyse (mémoire), sinon mise en file.
  let an: FxAnalysis | null = null;
  if (needs.level) {
    an = analysisFor(s, e, needs.level);
    if (!an) ensureLevel(s, e, needs.level, PRIO.visible);
  }
  // Plan anti-plis et stabilisation : 300 ms après le dernier changement ; gains instantanés en attendant.
  let plan: FxClipPlan | null = null;
  if (an && (needs.geometry || needs.stabilize)) {
    plan = eng.plans.peek(an, fx);
    if (!plan) schedulePlan(s, eng, e, item.id, an, fx);
    else setPlanPending(s, e, item.id, false);
  } else setPlanPending(s, e, item.id, false);

  const ft = (Number.isFinite(frameTime) ? frameTime : layer.sourceTime) + (FX_CALIBRATION.previewAddTsOrigin && an ? an.header.media.tsOrigin : 0);
  const key = `${item.id}|preview`;
  let mask: LiveMask | null = null;
  if (needs.liveMask && eng.masks) {
    try { mask = eng.masks.preview(key, ft, image, an ? motionOf(an) : null); } catch { mask = null; }
  }
  const lut = lutFor(s, eng, fx);

  // Échelle adaptative pendant la lecture ; image à l'arrêt : pleine résolution.
  let playing = false;
  try { playing = !!s.host.isPlaying(); } catch { /* hôte */ }
  const k = playing ? s.scale : 1;
  const ow = Math.max(1, Math.round(req.outW * k)), oh = Math.max(1, Math.round(req.outH * k));
  const sx = ow / req.outW, sy = oh / req.outH;
  const tf = req.toFrame;
  const toFrame: [number, number, number, number, number, number] = k === 1 ? tf : [tf[0] / sx, tf[1] / sx, tf[2] / sy, tf[3] / sy, tf[4], tf[5]];
  const t0 = now();
  const r = eng.render({
    key, mode: "preview", source: req.src, sourceCrop: req.crop, srcRect: req.srcRect, region: req.region, mediaSize: req.srcSize,
    out: { w: ow, h: oh }, frame: { w: req.frameW, h: req.frameH, toFrame }, fx, analysis: an, plan, frameTime: ft,
    timelineTime: req.timelineTime, mask, lut, still,
  });
  const dt = now() - t0;
  if (r.ok) {
    if (playing && s.lastFt.get(key) !== ft) recordTiming(s, dt);
    s.lastFt.set(key, ft);
    if (e.tainted) { e.tainted = false; e.taintFailed = false; s.taintNotified.delete(e.id); emit(); }
    return { canvas: r.canvas, crop: r.crop };
  }
  if (r.reason === "tainted") onTaint(s, e);
  return null;
}

function recordTiming(s: Session, ms: number): void {
  s.timings.push(ms);
  if (s.timings.length < 20) return;
  const sorted = s.timings.slice().sort((a, b) => a - b);
  const med = (sorted[9] + sorted[10]) / 2;
  s.timings = [];
  if (med > 22) s.scale = Math.max(0.5, s.scale * 0.85);
  else if (med < 12) s.scale = Math.min(1, s.scale * 1.1);
}

function setPlanPending(s: Session, e: MediaEntry, itemId: string, on: boolean): void {
  if (on === e.planPending.has(itemId)) return;
  if (on) e.planPending.add(itemId);
  else e.planPending.delete(itemId);
  emit();
}

interface PlanWant { key: string; timer: ReturnType<typeof setTimeout> | null; ctl: AbortController | null }

/** Plan qui n'est plus voulu : minuterie arrêtée, calcul abandonné (s'il n'est voulu par personne d'autre). */
function dropPlanWant(w: PlanWant): void {
  if (w.timer) { clearTimeout(w.timer); w.timer = null; }
  w.ctl?.abort();
  w.ctl = null;
}

function schedulePlan(s: Session, eng: FxEngine, e: MediaEntry, itemId: string, an: FxAnalysis, fx: ClipFx): void {
  setPlanPending(s, e, itemId, true);
  const key = `${an.id}|${fxGeoHash(fx)}|${fxStabHash(fx)}`;
  const cur = s.planWant.get(itemId);
  if (cur && cur.key === key) return;
  // Réglage changé : le plan précédent de cet élément ne bloque plus le Worker.
  if (cur) dropPlanWant(cur);
  const w: PlanWant = { key, timer: null, ctl: null };
  w.timer = setTimeout(() => {
    w.timer = null;
    if (s.disposed) return;
    const ctl = new AbortController();
    w.ctl = ctl;
    eng.plans.ensure(an, fx, ctl.signal).then(
      () => { if (s.planWant.get(itemId) === w) { s.planWant.delete(itemId); setPlanPending(s, e, itemId, false); } redrawSession(); },
      () => { if (s.planWant.get(itemId) === w) { s.planWant.delete(itemId); setPlanPending(s, e, itemId, false); } },
    );
  }, PLAN_DEBOUNCE_MS);
  s.planWant.set(itemId, w);
}

function lutFor(s: Session, eng: FxEngine, fx: ClipFx): FxLutHandle | null {
  const id = fx.lut?.id;
  if (!id) return null;
  const h = eng.luts.get(id);
  if (h) return h;
  const failedAt = s.lutFailed.get(id);
  if (!s.lutPending.has(id) && (failedAt === undefined || now() - failedAt > LUT_RETRY_MS)) {
    s.lutPending.add(id);
    s.lutFailed.delete(id);
    eng.luts.ensure(id, () => s.host.fetchLut(id)).then(
      (got) => { s.lutPending.delete(id); if (got) redrawSession(); else s.lutFailed.set(id, now()); emit(); },
      () => { s.lutPending.delete(id); s.lutFailed.set(id, now()); emit(); },
    );
  }
  return null;
}

function onTaint(s: Session, e: MediaEntry): void {
  if (!e.tainted) { e.tainted = true; emit(); }
  if (s.taintNotified.has(e.id)) return;
  s.taintNotified.add(e.id);
  try {
    const r = s.host.onTainted?.(e.id);
    if (r && typeof (r as Promise<unknown>).then === "function") {
      (r as Promise<boolean | void>).then(
        (ok) => { if (ok === false) { e.taintFailed = true; emit(); } },
        () => { e.taintFailed = true; emit(); },
      );
    } else if (!s.host.onTainted) {
      e.taintFailed = true;
      emit();
    }
  } catch {
    e.taintFailed = true;
    emit();
  }
}

/* ═══════════════════════ États (instantanés stables) ═══════════════════════ */

const IDLE: FxMediaStatus = Object.freeze({ state: "idle", level: null, progress: 0 }) as FxMediaStatus;
const statusCache = new Map<string, FxMediaStatus>();
let sessionCache: FxSessionStatus = Object.freeze({ engine: "off", pill: null }) as FxSessionStatus;

export function fxSubscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

const sameStatus = (a: FxMediaStatus, b: FxMediaStatus): boolean =>
  a.state === b.state && a.level === b.level && a.progress === b.progress && a.message === b.message && !!a.planPending === !!b.planPending && !!a.tainted === !!b.tainted;

function computeMediaStatus(s: Session, e: MediaEntry): FxMediaStatus {
  const want = maxLevel(e.clipLevel, e.warmLevel);
  const active = [e.recs.body, e.recs.face].find((r) => r && ACTIVE_PHASES.has(r.phase));
  let st: FxMediaStatus;
  let partial = false;
  if (active) {
    const computing = s.running === active && (active.phase === "models" || active.phase === "analyzing");
    const state: FxAnalysisState = computing && s.paused ? "paused" : active.phase === "resolving" ? "queued" : (active.phase as FxAnalysisState);
    const pct = Math.round(active.progress * 100);
    const message = state === "paused" ? FX_MSG.paused : state === "models" ? FX_MSG.models
      : state === "analyzing" ? (active.level === "body" ? FX_MSG.pillBody : FX_MSG.pillFace).replace("{n}", String(pct)) : undefined;
    st = { state, level: active.level, progress: Math.round(active.progress * 1000) / 1000, ...(message ? { message } : {}) };
  } else {
    let rec = want ? e.recs[want] : e.recs.body ?? e.recs.face;
    if (want === "face" && e.recs.body?.phase === "ready") rec = e.recs.body;
    if (!rec || rec.phase === "cancelled") st = { state: "idle", level: want, progress: 0 };
    else if (rec.phase === "ready") {
      const an = analysisFor(s, e, rec.level) ?? rec.an;
      const h = an?.header;
      let state: FxAnalysisState = "ready";
      let message: string | undefined;
      if (h && rec.level === "body" && h.stats.coverage < NO_SUBJECT) { state = "no-person"; message = FX_MSG.noPerson; }
      else if (h && h.stats.faceCoverage < NO_SUBJECT) { state = "no-face"; message = FX_MSG.noFace; }
      else {
        if (s.scope.localOnly.has(e.id)) state = "local-only";
        partial = !!an && fxPartialBody(an);
      }
      st = { state, level: an?.level ?? rec.level, progress: 1, ...(message ? { message } : {}) };
    } else st = { state: rec.phase as FxAnalysisState, level: rec.level, progress: 0, ...(rec.message ? { message: rec.message } : {}) };
  }
  if (e.planPending.size) st.planPending = true;
  if (e.tainted) {
    st.tainted = true;
    if (!st.message) st.message = e.taintFailed ? FX_MSG.pillTaintFailed : FX_MSG.pillTainted;
  } else if (partial) st.message = FX_MSG.partialBody; // onglet Body (AnalysisStatus readyNote)
  return st;
}

export function fxMediaStatus(mediaId: string): FxMediaStatus {
  const s = session;
  const e = s?.media.get(mediaId);
  if (!s || !e) { statusCache.delete(mediaId); return IDLE; }
  const next = computeMediaStatus(s, e);
  const prev = statusCache.get(mediaId);
  if (prev && sameStatus(prev, next)) return prev;
  const frozen = Object.freeze(next) as FxMediaStatus;
  statusCache.set(mediaId, frozen);
  return frozen;
}

function computePill(s: Session | null): string | null {
  if (!s || !s.anyFx) return null;
  if (engineFailed || engine?.status === "unsupported") return FX_MSG.pillUnsupported;
  if (engine?.status === "lost") return FX_MSG.pillLost;
  const r = s.running;
  if (r && (r.phase === "models" || r.phase === "analyzing")) return (r.level === "body" ? FX_MSG.pillBody : FX_MSG.pillFace).replace("{n}", String(Math.round(r.progress * 100)));
  let tainted = false, taintFailed = false;
  for (const e of s.media.values()) {
    if (e.planPending.size) return FX_MSG.pillOptimizing;
    if (e.tainted) { tainted = true; if (e.taintFailed) taintFailed = true; }
  }
  if (taintFailed) return FX_MSG.pillTaintFailed;
  if (tainted) return FX_MSG.pillTainted;
  return null;
}

export function fxSessionStatus(): FxSessionStatus {
  const eng: FxSessionStatus["engine"] = engine ? engine.status : engineP ? "loading" : "off";
  const pill = computePill(session);
  if (sessionCache.engine === eng && sessionCache.pill === pill) return sessionCache;
  sessionCache = Object.freeze({ engine: eng, pill }) as FxSessionStatus;
  return sessionCache;
}

/* ═══════════════════════ Commandes de l'interface ═══════════════════════ */

function entryById(s: Session, mediaId: string): MediaEntry | null {
  const known = s.media.get(mediaId);
  if (known) return known;
  const m = s.project?.media?.[mediaId];
  if (!m || m.kind === "audio") return null;
  const e = newEntry(s, m);
  const u = s.project ? fxMediaUses(s.project).get(mediaId) : undefined;
  if (u) updateEntry(s, e, m, u);
  return e;
}

/** Pré-chauffage (onglet Body, Face, Skin ou Stabilize ouvert) ou analyse demandée. */
export function fxEnsureAnalysis(mediaId: string, level: FxAnalysisLevel, prio: "high" | "normal" = "normal"): void {
  const s = session;
  if (!s || s.disposed) return;
  const e = entryById(s, mediaId);
  if (!e) return;
  e.warmLevel = maxLevel(e.warmLevel, level);
  ensureLevel(s, e, level, prio === "high" ? PRIO.high : PRIO.normal, true);
  emit();
}

export function fxRetryAnalysis(mediaId: string): void {
  const s = session;
  if (!s || s.disposed) return;
  const e = entryById(s, mediaId);
  if (!e) return;
  for (const lv of ["body", "face"] as const) {
    const r = e.recs[lv];
    if (r && !ACTIVE_PHASES.has(r.phase) && r.phase !== "ready") delete e.recs[lv];
  }
  e.taintFailed = false;
  s.lutFailed.clear();
  if (engineFailed) engineFailedAt = 0;
  const want = maxLevel(e.clipLevel, e.warmLevel);
  if (want) ensureLevel(s, e, want, PRIO.high, true);
  redrawSession();
  emit();
}

export function fxCancelAnalysis(mediaId: string): void {
  const s = session;
  const e = s?.media.get(mediaId);
  if (!s || !e) return;
  for (const r of Object.values(e.recs)) {
    if (!r || !ACTIVE_PHASES.has(r.phase)) continue;
    r.phase = "cancelled";
    r.ctl.abort();
  }
  emit();
}

/** « Hold to compare » : rendu classique tant que c'est tenu. */
export function fxSetCompare(on: boolean): void {
  const s = session;
  if (!s || s.compare === !!on) return;
  s.compare = !!on;
  redrawSession();
  emit();
}

export function fxCaps(): FxCaps | null {
  if (!engine) return null;
  try { return engine.caps(); } catch { return null; }
}

/** Import d'un .cube : FXL1, id sha256, envoi au stockage, puis prêt dans le moteur. */
export async function fxImportLut(file: File): Promise<FxLut> {
  const s = session;
  let text: string;
  try {
    // 65³ lignes ≈ 8 Mo de texte : au-delà, ce n'est pas une LUT utilisable.
    if (file.size > 24 * 1024 * 1024) throw new Error(LUT_TOO_LARGE);
    text = await file.text();
  } catch (e) {
    throw new Error((e as Error)?.message === LUT_TOO_LARGE ? LUT_TOO_LARGE : LUT_UNREADABLE);
  }
  let data;
  try {
    data = parseCube(text);
  } catch (e) {
    throw new Error((e as Error)?.message === LUT_TOO_LARGE ? LUT_TOO_LARGE : LUT_UNREADABLE);
  }
  const bytes = encodeFxl(data);
  const id = await lutId(bytes);
  const base = (data.title?.trim() || file.name.replace(/\.cube$/i, "").trim() || "LUT").replace(/[\u0000-\u001f\u007f]/g, "");
  const name = Array.from(base).slice(0, 60).join("");
  const host = s?.host;
  if (!host?.uploadLut) throw new Error(FX_MSG.lutUpload);
  let up: { id: string };
  try {
    up = await host.uploadLut(bytes, name);
  } catch {
    throw new Error(FX_MSG.lutUpload);
  }
  if (up.id !== id) throw new Error(FX_MSG.lutUpload);
  try {
    const eng = await engineFor(host);
    await eng.luts.add(bytes);
    s?.lutFailed.delete(id);
  } catch { /* moteur indisponible : la LUT sera relue depuis le stockage */ }
  redrawSession();
  return { id, name, size: data.size };
}

const thumbs = new Map<string, Promise<string | null>>();
const THUMBS_KEPT = 160;

/** Vignette d'une carte (Presets) : l'image du ruban rendue avec ce fx, en data URL. */
export function fxPresetThumb(imageUrl: string, fx: ClipFx, w: number, h: number): Promise<string | null> {
  const s = session;
  if (!s || !imageUrl) return Promise.resolve(null);
  const W = Math.max(8, Math.round(w)), H = Math.max(8, Math.round(h));
  const key = `${fnv1a32(imageUrl)}:${imageUrl.length}|${stableStringify(fx)}|${W}x${H}`;
  const hit = thumbs.get(key);
  if (hit) { thumbs.delete(key); thumbs.set(key, hit); return hit; }
  const p = renderThumb(s, imageUrl, fx, W, H).catch(() => null);
  thumbs.set(key, p);
  while (thumbs.size > THUMBS_KEPT) thumbs.delete(thumbs.keys().next().value as string);
  void p.then((v) => { if (v === null && thumbs.get(key) === p) thumbs.delete(key); });
  return p;
}

async function renderThumb(s: Session, url: string, fx: ClipFx, W: number, H: number): Promise<string | null> {
  if (typeof createImageBitmap === "undefined") return null;
  const eng = await engineFor(s.host).catch(() => null);
  if (!eng || !(await eng.ready())) return null;
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob);
  try {
    // Recadrage « cover » au format de la vignette.
    const want = W / H, have = bmp.width / Math.max(1, bmp.height);
    let cw = bmp.width, ch = bmp.height;
    if (have > want) cw = Math.max(1, Math.round(bmp.height * want));
    else ch = Math.max(1, Math.round(bmp.width / want));
    const cx = Math.round((bmp.width - cw) / 2), cy = Math.round((bmp.height - ch) / 2);
    const c = readFx({ fx }) ?? fx;
    const lid = c.lut?.id;
    const lut = lid ? eng.luts.get(lid) ?? (await eng.luts.ensure(lid, () => s.host.fetchLut(lid)).catch(() => null)) : null;
    const r = eng.renderFrame(bmp, c, null, 0, W, H, {
      key: "thumb", sourceCrop: { sx: cx, sy: cy, sw: cw, sh: ch }, mediaSize: { w: bmp.width, h: bmp.height },
      region: { x: cx / bmp.width, y: cy / bmp.height, w: cw / bmp.width, h: ch / bmp.height }, still: true, lut, plan: null,
    });
    if (!r.ok) return null;
    return await canvasToDataUrl(r.canvas, r.crop, W, H);
  } finally {
    bmp.close();
  }
}

async function canvasToDataUrl(src: CanvasImageSource, crop: { sx: number; sy: number; sw: number; sh: number }, W: number, H: number): Promise<string | null> {
  const doc = (globalThis as { document?: Document }).document;
  if (doc) {
    const c = doc.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, W, H);
    return c.toDataURL("image/jpeg", 0.85);
  }
  if (typeof OffscreenCanvas === "undefined") return null;
  const c = new OffscreenCanvas(W, H);
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, W, H);
  const b = await c.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  return await new Promise<string | null>((res) => {
    const fr = new FileReader();
    fr.onload = () => res(typeof fr.result === "string" ? fr.result : null);
    fr.onerror = () => res(null);
    fr.readAsDataURL(b);
  });
}

/* ═══════════════════════ Export ═══════════════════════ */

interface ExportNeed {
  mediaId: string;
  ref: MediaRef;
  level: FxAnalysisLevel;
  need: SidecarNeed | null;
  ranges: [number, number][] | undefined;
  tooLong: boolean;
}

/** Crochets d'export (undefined : aucun clip retouché actif). */
export async function exportFx(host: FxHost, project: Project, o: { onStage?: (s: string | null) => void; onNotice?: (msg: string) => void } = {}): Promise<ExportFxHooks | undefined> {
  // Clips retouchés actifs (pistes vidéo visibles).
  const clips: MediaItem[] = [];
  for (const tr of project.tracks ?? []) {
    if ((tr.kind !== "main" && tr.kind !== "overlay") || tr.hidden) continue;
    for (const it of tr.items) if (it.type === "media" && fxActive(readFx(it)) && project.media?.[it.mediaId] && project.media[it.mediaId].kind !== "audio") clips.push(it);
  }
  if (!clips.length) return undefined;
  const stage = (t: string | null): void => { try { o.onStage?.(t); } catch { /* interface */ } };
  let noticed = false;
  const notice = (msg: string): void => { if (noticed) return; noticed = true; try { o.onNotice?.(msg); } catch { /* interface */ } };

  let eng: FxEngine;
  try {
    eng = await engineFor(host);
  } catch {
    throw new FxFatalError(FX_MSG.engineLoad, "engine");
  }
  const s = session;
  const sameScope = !!s && !s.disposed && (s.host.cacheScope ?? "default") === (host.cacheScope ?? "default");
  const scope = sameScope ? s!.scope : scopeFor(host);
  // Même projet que l'éditeur ouvert : ses identités font foi (un média déposé pendant la
  // séance y est déjà connu sous sa clé R2).
  const idHost = sameScope ? s!.host : host;

  // Besoins par média : même règle que l'aperçu, donc le même fichier.
  const needs: ExportNeed[] = [];
  for (const [mediaId, u] of fxMediaUses(project)) {
    if (!u.level) continue;
    const ref = project.media[mediaId];
    const ident = safeIdentity(idHost, ref);
    const cov = fxCoverage(ref, u.ranges);
    if (cov === null) continue;
    if (cov === "too-long") { needs.push({ mediaId, ref, level: u.level, need: null, ranges: undefined, tooLong: true }); continue; }
    needs.push({ mediaId, ref, level: u.level, need: { mediaId, identity: ident, level: u.level, t0: cov.t0, t1: cov.t1 }, ranges: analyzerRanges(ref, u.ranges), tooLong: false });
  }
  const found = new Map<string, FxAnalysis>();
  let missing = false;
  for (const n of needs) {
    if (!n.need) { missing = true; continue; }
    const an = scope.cache.peek(n.need) ?? (await scope.cache.resolve(n.need).catch(() => null));
    if (an) found.set(n.mediaId, an);
    else missing = true;
  }

  const plans = new Map<string, FxClipPlan>();
  const masks = new Map<string, LiveMask | null>();
  const keys = new Set<string>();
  const fxOf = new Map<string, ClipFx>();
  const lutNames = new Map<string, string>();
  for (const it of clips) {
    const c = readFx(it)!;
    fxOf.set(it.id, c);
    if (c.lut?.id) lutNames.set(c.lut.id, c.lut.name || "LUT");
  }
  let recoveries = 0;

  const hooks: ExportFxHooks = {
    weight: missing ? 0.4 : 0.05,

    async prepare(_p, blob, onProgress, signal) {
      const prog = (p: number): void => { try { onProgress(Math.max(0, Math.min(1, p))); } catch { /* barre */ } };
      if (!(await eng.ready())) throw new FxFatalError(FX_MSG.webgl2, "unsupported");
      for (const n of needs) if (n.tooLong) throw new FxFatalError(FX_MSG.tooLong, "too-long");
      // 1. Analyses manquantes (single-flight avec celle que l'aperçu calcule peut-être déjà).
      const todo = needs.filter((n) => n.need && !found.has(n.mediaId));
      const total = { body: todo.filter((n) => n.level === "body").length, face: todo.filter((n) => n.level === "face").length };
      const index = { body: 0, face: 0 };
      let done = 0;
      for (const n of todo) {
        index[n.level]++;
        const label = (n.level === "body" ? FX_MSG.stageBody : FX_MSG.stageFace).replace("{i}", String(index[n.level])).replace("{n}", String(total[n.level]));
        const analyzer = eng.analyzer;
        if (!analyzer) throw new FxFatalError(fxAnalysisFailed("retouch analysis isn't available in this browser"), "analysis");
        // Avancement : celui de ce calcul, ou celui de l'aperçu si l'export le rejoint.
        const pk = progressKey(scope.name, n.need!);
        const show = (): void => {
          const pr = jobProgress.get(pk);
          if (!pr) return;
          stage(pr.models ? FX_MSG.stageModels : label);
          prog((0.9 * (done + Math.max(0, Math.min(1, pr.p)))) / todo.length);
        };
        stage(label);
        const poll = setInterval(show, 200);
        let an: FxAnalysis;
        try {
          an = await scope.cache.ensure(n.need!, async (sig) => {
            const b = await blob(n.mediaId);
            try {
              return await analyzer.analyze(b, {
                level: n.level, ranges: n.ranges, signal: sig,
                onProgress: (p, st) => { jobProgress.set(pk, { p, models: isModelsStage(p, st) }); show(); },
              });
            } finally {
              jobProgress.delete(pk);
            }
          }, signal);
        } catch (e) {
          if (isAbort(e) || signal?.aborted) throw e;
          if (codeOf(e) === "too-long") throw new FxFatalError(FX_MSG.tooLong, "too-long");
          throw new FxFatalError(fxAnalysisFailed(fxFailureReason(e)), "analysis");
        } finally {
          clearInterval(poll);
        }
        found.set(n.mediaId, an);
        done++;
        prog((0.9 * done) / todo.length);
        if (sameScope && s) adoptAnalysis(s, n, an);
      }
      // Publication des analyses en attente (best effort, 5 s au plus).
      await Promise.race([scope.cache.flush().catch(() => undefined), new Promise((r) => setTimeout(r, 5000))]);
      // 2. Plans anti-plis et stabilisation.
      const planClips = clips.filter((it) => {
        const m = project.media[it.mediaId];
        const nd = fxNeeds(fxOf.get(it.id)!, { still: m.kind === "image" || it.freeze });
        return nd.geometry || nd.stabilize;
      });
      if (planClips.length) stage(FX_MSG.stagePrepare);
      for (const it of planClips) {
        const an = found.get(it.mediaId);
        if (!an) throw new FxFatalError(fxAnalysisFailed("the analysis is missing"), "analysis");
        plans.set(it.id, await eng.plans.ensure(an, fxOf.get(it.id)!, signal));
      }
      prog(0.95);
      // 3. LUT : toutes, sinon on s'arrête (jamais un export sans la LUT demandée).
      for (const [id, name] of lutNames) {
        const h = await eng.luts.ensure(id, () => host.fetchLut(id)).catch(() => null);
        if (!h) throw new FxFatalError(fxLutFailed(name), "lut");
      }
      // 4. Masques vivants : modèle chargé avant la première image (repli couleur sinon).
      // Préchauffage TOUJOURS fait, même si status() dit « ready » : le Worker s'arrête après
      // 20 s sans travail (WORKER_IDLE_MS) et son segmenteur repart de zéro au message suivant,
      // alors que status() reste « ready ». Sans ce préchauffage, la première image de l'export
      // attendait ce chargement (QA 2026-10-27, Apple M4 : 4,1 s, barre figée à 15 % sans
      // étape ; 0,1 s quand le Worker tournait encore). Rapide (Worker vivant) : aucune étape.
      const wantMask = clips.some((it) => fxNeeds(fxOf.get(it.id)!, { still: project.media[it.mediaId].kind === "image" || it.freeze }).liveMask);
      if (wantMask) {
        if (!eng.masks) notice(FX_MSG.skinModel);
        else {
          // Une image noire DESSINÉE : un canvas jamais dessiné ne se copie pas (createImageBitmap
          // refuse), et rien ne serait chargé.
          const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(16, 16) : null;
          const cx = c?.getContext("2d");
          if (c && cx) {
            cx.fillRect(0, 0, 16, 16);
            const slow = setTimeout(() => stage(FX_MSG.stageModels), MASK_WARM_STAGE_MS);
            try { await eng.masks.exact("__warm", 0, c); } catch { /* repli couleur */ } finally { clearTimeout(slow); }
            eng.masks.reset("__warm");
          }
          const st = eng.masks.status();
          if (st === "error" || st === "unavailable") notice(FX_MSG.skinModel);
        }
      }
      prog(1);
      stage(null);
    },

    async beforeLayer(layer, image, frameTime) {
      const c = readFx(layer.item);
      if (!c || !fxActive(c) || !layer.media) return;
      const still = layer.media.kind === "image" || layer.item.freeze;
      const nd = fxNeeds(c, { still });
      const an = nd.level ? found.get(layer.item.mediaId) ?? null : null;
      const ft = frameTime ?? (still ? 0 : layer.sourceTime);
      const key = `${layer.item.id}|export`;
      keys.add(key);
      if (nd.liveMask && eng.masks) {
        let mk: LiveMask | null = null;
        try { mk = await eng.masks.exact(key, ft, image, an ? motionOf(an) : null); } catch { mk = null; }
        masks.set(layer.item.id, mk);
        if (!mk) { const st = eng.masks.status(); if (st === "error" || st === "unavailable") notice(FX_MSG.skinModel); }
      }
      if (nd.geometry && an) await eng.prefetch(an, c, plans.get(layer.item.id) ?? null, ft, 15);
    },

    render(layer, req, frameTime) {
      const c = readFx(layer.item);
      if (!c || !fxActive(c) || !layer.media) return null;
      const still = layer.media.kind === "image" || layer.item.freeze;
      const nd = fxNeeds(c, { still });
      const an = nd.level ? found.get(layer.item.mediaId) ?? null : null;
      const ft = frameTime ?? (still ? 0 : layer.sourceTime);
      const lid = c.lut?.id;
      const r = eng.render({
        key: `${layer.item.id}|export`, mode: "export", source: req.src, sourceCrop: req.crop, srcRect: req.srcRect, region: req.region,
        mediaSize: req.srcSize, out: { w: req.outW, h: req.outH }, frame: { w: req.frameW, h: req.frameH, toFrame: req.toFrame },
        fx: c, analysis: an, plan: plans.get(layer.item.id) ?? null, frameTime: ft, timelineTime: req.timelineTime,
        mask: nd.liveMask ? masks.get(layer.item.id) ?? null : null, lut: lid ? eng.luts.get(lid) : null, still,
      });
      return fxExportOutcome(r, { lutName: lid ? lutNames.get(lid) : undefined });
    },

    async recover(e) {
      if (!isRetryable(e)) return false;
      recoveries++;
      if (recoveries > 3) throw new FxFatalError(FX_MSG.reset3, "reset");
      if (!(await eng.ready())) throw new FxFatalError(FX_MSG.webgl2, "unsupported");
      return true;
    },

    end() {
      for (const k of keys) { try { eng.masks?.reset(k); } catch { /* rien */ } }
      try { eng.trim(); } catch { /* rien */ }
      masks.clear();
      redrawSession();
    },
  };
  return hooks;
}

/** Une analyse faite par l'export sert aussi à l'aperçu de la session. */
function adoptAnalysis(s: Session, n: ExportNeed, an: FxAnalysis): void {
  if (s.disposed) return;
  const e = s.media.get(n.mediaId);
  if (!e) return;
  const nd = needFor(e, n.level);
  if (!nd || nd === "too-long") return;
  const cur = e.recs[n.level];
  if (cur && ACTIVE_PHASES.has(cur.phase)) {
    if (cur.key === nd.key) return; // elle finira d'elle-même (même tâche)
    cur.ctl.abort();
  }
  e.recs[n.level] = { level: n.level, key: nd.key, need: nd.need, ranges: nd.ranges, phase: "ready", progress: 1, prio: PRIO.export, seq: s.seq++, ctl: new AbortController(), an };
  redrawSession();
  emit();
}

/* ═══════════════════════ Tests ═══════════════════════ */

/** Tests : oublie la session, le moteur, les caches. */
export function __resetFxBridgeForTests(): void {
  if (session) disposeSession(session);
  session = null;
  for (const u of engineUnsubs) { try { u(); } catch { /* rien */ } }
  engineUnsubs = [];
  engine = null;
  engineP = null;
  engineFailed = false;
  engineFailedAt = 0;
  scopes.clear();
  jobProgress.clear();
  statusCache.clear();
  thumbs.clear();
  sessionCache = Object.freeze({ engine: "off", pill: null }) as FxSessionStatus;
}
