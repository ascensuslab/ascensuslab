// Retouch (fx) — UN seul chargeur MediaPipe (tasks-vision 1.1.0, modèles épinglés en /1/),
// spec §6.2. Chargé PAR URL (jamais empaqueté) : import(/* webpackIgnore */ url), d'abord
// vision_bundle.mjs puis le repli « +esm » de jsDelivr ; le WebAssembly vient de ${cdn}/wasm
// (variante ES-module dans un Worker module, où importScripts() n'existe pas).
//   - délégué GPU d'abord, CPU en repli ; le plantage du GPU de WebKit (bug 321693) ne se
//     rattrape pas : le fil principal pose un marqueur « fx:mp-gpu-pending » juste avant le
//     travail GPU et l'efface à la première image réussie ; un marqueur laissé par une page
//     morte force le CPU (« fx:mp-cpu ») sur cet appareil (détails plus bas) ;
//   - tâches neuves pour chaque analyse, fermées à la fin ; horodatages en ms strictement
//     croissants ;
//   - un segmenteur IMAGE à part pour les masques vivants (§9).
// Aucun accès au DOM, au GPU ni au réseau à l'import.

import {
  FX_CALIBRATION, MEDIAPIPE_CDN, MEDIAPIPE_VERSION, MODEL_URLS,
  type FxAnalysisLevel, type FxModelKind, type FxaHeader, type SegmenterLike,
} from "../types";

export interface MediaPipeConfig { cdn?: string; models?: Partial<Record<FxModelKind, string>>; delegate?: "GPU" | "CPU" }

/* ─────────────── Types minimaux de tasks-vision (chargé par URL, sans ses .d.ts) ─────────────── */

export interface MpLandmark { x: number; y: number; z?: number; visibility?: number; presence?: number }
export interface MpMask { width: number; height: number; getAsFloat32Array(): Float32Array; close(): void }
export interface MpPoseResult { landmarks?: MpLandmark[][]; segmentationMasks?: MpMask[]; close?(): void }
export interface MpFaceResult { faceLandmarks?: MpLandmark[][]; facialTransformationMatrixes?: { rows?: number; columns?: number; data: number[] }[] }
export interface MpSegResult { confidenceMasks?: MpMask[]; close?(): void }
interface MpTask { close(): void }
export interface MpPoseTask extends MpTask { detectForVideo(img: TexImageSource, ts: number): MpPoseResult; detect(img: TexImageSource): MpPoseResult }
export interface MpFaceTask extends MpTask { detectForVideo(img: TexImageSource, ts: number): MpFaceResult; detect(img: TexImageSource): MpFaceResult }
export interface MpSegTask extends MpTask { segmentForVideo(img: TexImageSource, ts: number): MpSegResult; segment(img: TexImageSource): MpSegResult }
interface MpFactory<T> { createFromOptions(fileset: unknown, opts: Record<string, unknown>): Promise<T> }
interface MpModule {
  FilesetResolver: { forVisionTasks(basePath: string, useModule?: boolean): Promise<unknown> };
  PoseLandmarker: MpFactory<MpPoseTask>;
  FaceLandmarker: MpFactory<MpFaceTask>;
  ImageSegmenter: MpFactory<MpSegTask>;
}

/* ─────────────── Chargement ─────────────── */

const visionCache = new Map<string, Promise<{ mod: MpModule; fileset: unknown }>>();

/** Dans un Worker MODULE : importScripts existe mais lève toujours (TypeError) ; dans un Worker
 *  classique (ce que next build produit), importScripts() sans argument ne fait rien et la variante
 *  ES-module du WebAssembly (« export default ») y échouerait — il faut alors la variante classique. */
export function inModuleWorker(): boolean {
  const g = globalThis as { importScripts?: (...urls: string[]) => void; document?: unknown };
  if (typeof g.importScripts !== "function" || typeof g.document !== "undefined") return false;
  try { g.importScripts(); return false; } catch { return true; }
}

async function importUrl(url: string): Promise<MpModule> {
  return (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)) as MpModule;
}

/** Module tasks-vision et jeu de fichiers WebAssembly (une fois par CDN). */
export function loadVision(cdn: string = MEDIAPIPE_CDN): Promise<{ mod: MpModule; fileset: unknown }> {
  let p = visionCache.get(cdn);
  if (!p) {
    p = (async () => {
      let mod: MpModule;
      try { mod = await importUrl(`${cdn}/vision_bundle.mjs`); } catch { mod = await importUrl(`${cdn}/+esm`); }
      const fileset = await mod.FilesetResolver.forVisionTasks(`${cdn}/wasm`, inModuleWorker());
      return { mod, fileset };
    })();
    p.catch(() => visionCache.delete(cdn));
    visionCache.set(cdn, p);
  }
  return p;
}

export function modelUrl(cfg: MediaPipeConfig | undefined, kind: FxModelKind): string {
  return cfg?.models?.[kind] ?? MODEL_URLS[kind];
}

/** Modèles inscrits dans l'en-tête de l'analyse. */
export function headerModels(level: FxAnalysisLevel, cfg?: MediaPipeConfig): FxaHeader["models"] {
  const m: FxaHeader["models"] = { vision: MEDIAPIPE_VERSION, face: modelUrl(cfg, "face") };
  if (level === "body") { m.pose = modelUrl(cfg, "pose"); m.seg = modelUrl(cfg, "segmenter"); }
  return m;
}

export interface VisionTasks {
  delegate: "GPU" | "CPU";
  /** Mode de la pose (FX_CALIBRATION.poseRunningMode en vidéo), inscrit dans l'en-tête. */
  runningMode: "VIDEO" | "IMAGE";
  face: MpFaceTask;
  pose: MpPoseTask | null;
  seg: MpSegTask | null;
  close(): void;
}

/** Tâches neuves d'une analyse : visage (toujours), pose + segmenteur (niveau corps). GPU d'abord. */
/** `onGpuStart` est appelé (et attendu) juste avant le travail GPU : le marqueur de plantage est posé là. */
export async function createTasks(level: FxAnalysisLevel, cfg: MediaPipeConfig | undefined, o: { still: boolean; delegate: "GPU" | "CPU"; onGpuStart?: () => void | Promise<void> }): Promise<VisionTasks> {
  const { mod, fileset } = await loadVision(cfg?.cdn ?? MEDIAPIPE_CDN);
  const make = async (delegate: "GPU" | "CPU"): Promise<VisionTasks> => {
    const made: MpTask[] = [];
    try {
      const video = !o.still;
      const poseMode = video ? FX_CALIBRATION.poseRunningMode : "IMAGE";
      const face = await mod.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: modelUrl(cfg, "face"), delegate },
        runningMode: video ? "VIDEO" : "IMAGE", numFaces: 1,
        outputFacialTransformationMatrixes: true, outputFaceBlendshapes: false,
      });
      made.push(face);
      let pose: MpPoseTask | null = null, seg: MpSegTask | null = null;
      if (level === "body") {
        // Masque de la pose : GPU seulement. Sur le délégué CPU, tasks-vision 1.1.0 s'arrête net dès la
        // première image (« Check failed: 1 == ChannelSize() », WASM abandonné, appel jamais rendu) :
        // la silhouette se passe alors de la porte du masque de pose (comme PE sans « raw »).
        pose = await mod.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: modelUrl(cfg, "pose"), delegate },
          runningMode: poseMode, numPoses: 1, outputSegmentationMasks: delegate === "GPU",
          minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
        });
        made.push(pose);
        seg = await mod.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: modelUrl(cfg, "segmenter"), delegate },
          runningMode: video ? "VIDEO" : "IMAGE", outputConfidenceMasks: true, outputCategoryMask: false,
        });
        made.push(seg);
      }
      return {
        delegate, runningMode: level === "body" ? poseMode : video ? "VIDEO" : "IMAGE", face, pose, seg,
        close() { for (const t of made) { try { t.close(); } catch { /* déjà fermée */ } } },
      };
    } catch (e) {
      for (const t of made) { try { t.close(); } catch { /* déjà fermée */ } }
      throw e;
    }
  };
  if (o.delegate === "GPU") {
    try { await o.onGpuStart?.(); } catch { /* sans effet */ }
    try { return await make("GPU"); } catch { /* repli processeur */ }
  }
  return make("CPU");
}

/** Segmenteur IMAGE à part (masques vivants), GPU d'abord. */
export async function createImageSegmenter(cfg: MediaPipeConfig | undefined, delegate: "GPU" | "CPU"): Promise<MpSegTask> {
  const { mod, fileset } = await loadVision(cfg?.cdn ?? MEDIAPIPE_CDN);
  const make = (d: "GPU" | "CPU"): Promise<MpSegTask> => mod.ImageSegmenter.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: modelUrl(cfg, "segmenter"), delegate: d },
    runningMode: "IMAGE", outputConfidenceMasks: true, outputCategoryMask: false,
  });
  if (delegate === "GPU") { try { return await make("GPU"); } catch { /* repli */ } }
  return make("CPU");
}

/** Horodatages MediaPipe : round(t·1000), strictement croissants (+1 ms si égaux). */
export class MsClock {
  private last = -Infinity;
  next(tSec: number): number {
    let ms = Math.round(tSec * 1000);
    if (!(ms > this.last)) ms = this.last + 1;
    this.last = ms;
    return ms;
  }
}

/* ─────────────── Marqueurs du délégué GPU (fil principal) ─────────────── */
// Le plantage du délégué GPU (WebKit 321693) tue l'onglet sans exception : un marqueur posé AVANT
// le travail GPU et resté là signale ce plantage. Pour qu'un départ ordinaire ne passe pas pour un
// plantage :
//   - le marqueur ne couvre que le travail GPU (création des tâches → première image), pas
//     l'ouverture de la vidéo ni le chargement du WebAssembly ;
//   - une clé par page (« fx:mp-gpu-pending:<page> », { tab, ts }), rafraîchie toutes les 3 s : la
//     page vivante d'un autre onglet n'est pas prise pour une page morte (> 15 s sans nouvelles) ;
//     une page précédente du MÊME onglet (sessionStorage) est morte dès 6 s sans nouvelles ;
//   - effacé quand la page part (pagehide) ou passe en arrière-plan (iPhone qui libère l'onglet),
//     reposé au retour si le travail GPU n'a pas encore rendu d'image ;
//   - le CPU forcé (« fx:mp-cpu », { ts, ua }) est retenté après 30 jours ou un changement de
//     navigateur (version comprise).
// Chaque accès au stockage est dans un try/catch ; dans un Worker (pas de stockage), rien.

export const GPU_PENDING_KEY = "fx:mp-gpu-pending";
export const CPU_FORCE_KEY = "fx:mp-cpu";
const TAB_KEY = "fx:mp-tab";
export const GPU_MARKER_BEAT_MS = 3_000;
export const GPU_MARKER_STALE_MS = 15_000;
export const CPU_FORCE_MAX_MS = 30 * 24 * 3600 * 1000;

function ls(): Storage | null {
  try { return (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { return null; }
}
function sessionStore(): Storage | null {
  try { return (globalThis as { sessionStorage?: Storage }).sessionStorage ?? null; } catch { return null; }
}
const userAgent = (): string => { try { return (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent ?? ""; } catch { return ""; } };
/** Objet JSON lu dans le stockage, sinon null (ancien format, valeur abîmée). */
function readObj(v: string | null): Record<string, unknown> | null {
  if (v == null) return null;
  try {
    const o: unknown = JSON.parse(v);
    return o && typeof o === "object" ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
const randomId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const pageId = randomId();
const ownKey = `${GPU_PENDING_KEY}:${pageId}`;
let tabCache: string | null = null;
/** Identifiant de l'onglet : survit au rechargement (sessionStorage), sinon celui de la page. */
function tabId(): string {
  if (tabCache) return tabCache;
  let t: string | null = null;
  try {
    const s = sessionStore();
    t = s?.getItem(TAB_KEY) ?? null;
    if (!t && s) { t = randomId(); s.setItem(TAB_KEY, t); }
  } catch { t = null; }
  tabCache = t ?? pageId;
  return tabCache;
}

let holders = 0;
let beat: ReturnType<typeof setInterval> | null = null;
let lifecycleHooked = false;

const pageHidden = (): boolean => {
  try { return (globalThis as { document?: { visibilityState?: string } }).document?.visibilityState === "hidden"; } catch { return false; }
};
function writeOwn(): void {
  try { ls()?.setItem(ownKey, JSON.stringify({ tab: tabId(), ts: Date.now() })); } catch { /* stockage refusé */ }
}
function removeOwn(): void {
  try { ls()?.removeItem(ownKey); } catch { /* stockage refusé */ }
}
function hookLifecycle(): void {
  if (lifecycleHooked) return;
  lifecycleHooked = true;
  try {
    const g = globalThis as { addEventListener?: (t: string, fn: () => void) => void; document?: { addEventListener?: (t: string, fn: () => void) => void } };
    // Page qui part (rechargement, fermeture, navigation) : ce n'est pas un plantage.
    g.addEventListener?.("pagehide", removeOwn);
    g.addEventListener?.("pageshow", () => { if (holders > 0 && !pageHidden()) writeOwn(); });
    // Arrière-plan : l'iPhone peut libérer l'onglet sans prévenir ; reposé au retour si le travail continue.
    g.document?.addEventListener?.("visibilitychange", () => {
      if (pageHidden()) removeOwn();
      else if (holders > 0) writeOwn();
    });
  } catch { /* pas d'événements : le marqueur reste le seul signal */ }
}

let lastScan = -Infinity;
/** Au démarrage et avant chaque travail (une fois par seconde au plus, sauf `force`) : un marqueur
 *  laissé par une page morte force le processeur. */
export function checkGpuCrashMarker(force = false): void {
  const s = ls();
  if (!s) return;
  const now = Date.now();
  if (!force && now - lastScan < 1_000 && now >= lastScan) return;
  lastScan = now;
  try {
    const tab = tabId(), keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k !== ownKey && (k === GPU_PENDING_KEY || k.startsWith(`${GPU_PENDING_KEY}:`))) keys.push(k);
    }
    for (const k of keys) {
      const m = readObj(s.getItem(k));
      const ts = typeof m?.ts === "number" ? m.ts : 0;
      const sameTab = m?.tab === tab;
      // Ancien format (une date seule) ; page précédente de cet onglet muette depuis deux battements (un
      // onglet dupliqué, vivant, rafraîchit la sienne) ; page de n'importe quel onglet muette depuis 15 s.
      const age = now - ts;
      if (k === GPU_PENDING_KEY || (sameTab && !(age <= 2 * GPU_MARKER_BEAT_MS)) || !(age <= GPU_MARKER_STALE_MS)) {
        forceCpu();
        s.removeItem(k);
      }
    }
  } catch { /* stockage refusé : pas de marqueur */ }
}

/** Le processeur est-il forcé sur cet appareil (plantage du GPU, pas encore expiré) ? */
export function cpuForced(): boolean {
  const s = ls();
  if (!s) return false;
  try {
    const v = s.getItem(CPU_FORCE_KEY);
    if (v == null) return false;
    const m = readObj(v);
    const now = Date.now(), ua = userAgent();
    if (!m || typeof m.ts !== "number") {
      // Ancien format (« 1 ») : daté d'aujourd'hui.
      s.setItem(CPU_FORCE_KEY, JSON.stringify({ ts: now, ua }));
      return true;
    }
    const otherBrowser = typeof m.ua === "string" && !!m.ua && !!ua && m.ua !== ua;
    if (otherBrowser || now - m.ts > CPU_FORCE_MAX_MS || m.ts > now + 24 * 3600 * 1000) {
      s.removeItem(CPU_FORCE_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Délégué à demander : explicite, sinon CPU si l'appareil est marqué, sinon GPU. */
export function preferredDelegate(explicit?: "GPU" | "CPU"): "GPU" | "CPU" {
  if (explicit) return explicit;
  checkGpuCrashMarker();
  return cpuForced() ? "CPU" : "GPU";
}

/** Pose le marqueur juste avant un travail GPU ; la fonction rendue le lève (une fois, sans effet ensuite).
 *  Plusieurs travaux à la fois partagent la clé de la page. */
export function markGpuPending(): () => void {
  const s = ls();
  if (!s) return () => undefined;
  holders++;
  hookLifecycle();
  if (!pageHidden()) writeOwn();
  if (!beat) {
    beat = setInterval(() => { if (holders > 0 && !pageHidden()) writeOwn(); }, GPU_MARKER_BEAT_MS);
    (beat as unknown as { unref?: () => void }).unref?.();
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holders = Math.max(0, holders - 1);
    if (holders) return;
    if (beat) { clearInterval(beat); beat = null; }
    removeOwn();
  };
}

export function forceCpu(): void {
  try { ls()?.setItem(CPU_FORCE_KEY, JSON.stringify({ ts: Date.now(), ua: userAgent() })); } catch { /* stockage refusé */ }
}

/** Tests : clé de cette page et identifiant de l'onglet. */
export function gpuMarkerIdsForTests(): { ownKey: string; tab: string } {
  return { ownKey, tab: tabId() };
}

/* ─────────────── Masques vivants ─────────────── */

/** RGBA8 du LiveMask depuis les confiances du modèle multiclasse (0 fond, 1 cheveux, 2 peau du corps,
 *  3 peau du visage, 4 vêtements, 5 autres) : R peau, G personne, B cheveux, A peau du visage. */
export function liveMaskFromConfidence(masks: readonly { width: number; height: number; getAsFloat32Array(): Float32Array }[] | undefined): { w: number; h: number; data: Uint8Array } | null {
  if (!masks || !masks.length) return null;
  const w = masks[0].width, h = masks[0].height, n = w * h, data = new Uint8Array(4 * n);
  const q = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  if (masks.length < 4) {
    // Modèle à une classe (personne) : peau inconnue, seulement la personne.
    const p = masks.length > 1 ? masks[0].getAsFloat32Array() : null, one = masks[masks.length > 1 ? 1 : 0].getAsFloat32Array();
    for (let i = 0; i < n; i++) data[4 * i + 1] = q(p ? 1 - p[i] : one[i]);
    return { w, h, data };
  }
  const bg = masks[0].getAsFloat32Array(), hair = masks[1].getAsFloat32Array(), body = masks[2].getAsFloat32Array(), face = masks[3].getAsFloat32Array();
  for (let i = 0; i < n; i++) {
    data[4 * i] = q(Math.min(1, body[i] + face[i]));
    data[4 * i + 1] = q(1 - bg[i]);
    data[4 * i + 2] = q(hair[i]);
    data[4 * i + 3] = q(face[i]);
  }
  return { w, h, data };
}

/** Segmente une image avec un segmenteur IMAGE (partagé ou le nôtre) et ferme ses masques. */
export function segmentLive(seg: SegmenterLike | MpSegTask, image: TexImageSource): { w: number; h: number; data: Uint8Array } | null {
  const res = (seg as SegmenterLike).segment(image) as MpSegResult;
  try {
    return liveMaskFromConfidence(res.confidenceMasks);
  } finally {
    if (res.close) { try { res.close(); } catch { /* déjà fermé */ } }
    else for (const m of res.confidenceMasks ?? []) { try { m.close(); } catch { /* déjà fermé */ } }
  }
}
