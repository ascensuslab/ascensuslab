// Éditeur vidéo v2 — détourage (« Cutout ») : suppression du fond dans le
// navigateur, gratuite, par MediaPipe Image Segmenter (modèle « selfie
// multiclass » : fond, cheveux, peau, vêtements…). Le masque = 1 − confiance
// du fond, aligné sur l'image source entière (render.ts le pose avec
// destination-in, bords adoucis par la mise à l'échelle).
//
// Chargé À LA DEMANDE depuis les CDN publics (aucune dépendance npm) :
//   - code + WebAssembly : jsDelivr, version épinglée ;
//   - modèle : storage.googleapis.com (mediapipe-models), ~16 Mo, mis en cache
//     par le navigateur après le premier détourage.
//
// Deux usages :
//   - aperçu (player.ts) : SYNCHRONE — masque calculé sur l'image affichée et
//     gardé par élément et par tranche de 1/15 s ; tant que le modèle charge,
//     le clip s'affiche entier (pas d'écran vide) ;
//   - export (export.ts) : un masque exact par image, sur l'image décodée.
//
// Ce module ne touche au DOM qu'à l'appel (jamais à l'import).
import type { MediaLayer } from "./evaluate";

export const MEDIAPIPE_VERSION = "1.1.0";
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}`;
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite";

// Types minimaux de @mediapipe/tasks-vision (chargé par URL, donc sans ses .d.ts).
interface MpMask { width: number; height: number; getAsFloat32Array(): Float32Array; close(): void }
interface MpResult { confidenceMasks?: MpMask[]; close?: () => void }
interface MpSegmenter { segment(image: TexImageSource): MpResult; close(): void }
interface MpModule {
  FilesetResolver: { forVisionTasks(basePath: string): Promise<unknown> };
  ImageSegmenter: { createFromOptions(fileset: unknown, opts: Record<string, unknown>): Promise<MpSegmenter> };
}

export type SegmenterStatus = "idle" | "loading" | "ready" | "error";

let status: SegmenterStatus = "idle";
let loading: Promise<MpSegmenter | null> | null = null;
let segmenter: MpSegmenter | null = null;
const listeners = new Set<(s: SegmenterStatus) => void>();

function setStatus(s: SegmenterStatus) {
  status = s;
  for (const fn of listeners) fn(s);
}

export const segmenterStatus = (): SegmenterStatus => status;
export function onSegmenterStatus(fn: (s: SegmenterStatus) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

async function importMediaPipe(): Promise<MpModule> {
  // URL absolue : ni webpack ni Turbopack ne doivent l'empaqueter.
  try {
    return (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${CDN}/vision_bundle.mjs`)) as MpModule;
  } catch {
    return (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${CDN}/+esm`)) as MpModule;
  }
}

/** Le segmenteur, chargé une fois (GPU d'abord, processeur en repli). `delegate: "CPU"` (Retouch,
 *  appareil où le délégué GPU a planté) : processeur seulement, si c'est cet appel qui le charge. */
export function loadSegmenter(o?: { delegate?: "GPU" | "CPU" }): Promise<MpSegmenter | null> {
  if (segmenter) return Promise.resolve(segmenter);
  if (loading) return loading;
  setStatus("loading");
  loading = (async () => {
    try {
      const mp = await importMediaPipe();
      const fileset = await mp.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
      const make = (delegate: "GPU" | "CPU") => mp.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: "IMAGE",
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
      segmenter = o?.delegate === "CPU" ? await make("CPU") : await make("GPU").catch(() => make("CPU"));
      setStatus("ready");
      return segmenter;
    } catch (e) {
      console.warn("[edits] segmentation unavailable", e);
      loading = null; // un nouvel essai reste possible (réseau revenu)
      setStatus("error");
      return null;
    }
  })();
  return loading;
}

/** Lab retouch (LE2, 2026-12-05): frees the loaded segmenter (its GPU context) when the lightbox's retouch closes; the
 *  next use loads it again. A load in flight is left to finish (it is then kept, as before). */
export function releaseSegmenter(): void {
  const seg = segmenter;
  if (!seg) return;
  segmenter = null;
  loading = null;
  try { seg.close(); } catch { /* déjà libéré */ }
  setStatus("idle");
}

type MaskCanvas = HTMLCanvasElement | OffscreenCanvas;

function canvas(w: number, h: number): MaskCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Masque alpha (blanc opaque = personne) d'une image, ou null. */
export function segmentImage(seg: MpSegmenter, image: CanvasImageSource): MaskCanvas | null {
  let res: MpResult | null = null;
  try {
    res = seg.segment(image as TexImageSource);
    const masks = res.confidenceMasks;
    if (!masks?.length) return null;
    const m = masks[0];
    const w = m.width, h = m.height;
    const conf = m.getAsFloat32Array();
    // Plusieurs classes : le masque 0 est le fond. Une seule : c'est la personne.
    const bg = masks.length > 1;
    const out = canvas(w, h);
    const ctx = (out as OffscreenCanvas).getContext("2d") as OffscreenCanvasRenderingContext2D | null;
    if (!ctx) return null;
    const img = ctx.createImageData(w, h);
    const d = img.data;
    for (let i = 0; i < w * h; i++) {
      const p = bg ? 1 - conf[i] : conf[i];
      // Bord resserré (0,25 → 0,75) : moins de halo, toujours sans escalier.
      const a = Math.min(1, Math.max(0, (p - 0.25) / 0.5));
      const k = i * 4;
      d[k] = d[k + 1] = d[k + 2] = 255;
      d[k + 3] = Math.round(a * 255);
    }
    ctx.putImageData(img, 0, 0);
    return out;
  } catch {
    // Image sans CORS (canvas « sali ») ou contexte GPU perdu : pas de masque.
    return null;
  } finally {
    if (res?.close) res.close();
    else for (const mk of res?.confidenceMasks ?? []) { try { mk.close(); } catch { /* déjà libéré */ } }
  }
}

/** Fournisseur de masques de l'APERÇU : synchrone, mis en cache par élément
 *  et par tranche de temps. `onReady` : le modèle vient d'arriver (redessiner). */
export function createPreviewMasks(onReady: () => void): (layer: MediaLayer, image: CanvasImageSource | null) => MaskCanvas | null {
  const BUCKETS_PER_S = 15;
  const MAX = 90;
  const cache = new Map<string, MaskCanvas>();
  let slow = false;
  let lastCompute = 0;
  // Clé = élément + MÉDIA + tranche : après un « Replace » ou un emplacement de
  // modèle rempli, l'élément garde son id mais pas son image.
  const nearest = (itemId: string, mediaId: string, bucket: number): MaskCanvas | null => {
    let best: MaskCanvas | null = null, bd = Infinity;
    for (const [k, v] of cache) {
      const [id, mid, b] = k.split("|");
      if (id !== itemId || mid !== mediaId) continue;
      const d = Math.abs(Number(b) - bucket);
      if (d < bd) { bd = d; best = v; }
    }
    return bd <= BUCKETS_PER_S ? best : null;
  };
  return (layer, image) => {
    if (!segmenter) {
      if (status === "idle") void loadSegmenter().then((s) => { if (s) onReady(); });
      return null;
    }
    if (!image) return null;
    const bucket = Math.round(layer.sourceTime * BUCKETS_PER_S);
    const mediaId = layer.item.mediaId;
    const key = `${layer.item.id}|${mediaId}|${bucket}`;
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit); // le plus récent en dernier (LRU)
      return hit;
    }
    // Appareil lent (> 50 ms par masque) : au plus 10 calculs par seconde,
    // le masque le plus proche sert entre deux.
    const now = performance.now();
    if (slow && now - lastCompute < 100) return nearest(layer.item.id, mediaId, bucket);
    const t0 = performance.now();
    const m = segmentImage(segmenter, image);
    lastCompute = performance.now();
    slow = lastCompute - t0 > 50;
    if (!m) return nearest(layer.item.id, mediaId, bucket);
    cache.set(key, m);
    while (cache.size > MAX) cache.delete(cache.keys().next().value as string);
    return m;
  };
}

/** Fournisseur de masques de l'EXPORT : un masque exact par image. */
export async function exportMask(_layer: MediaLayer, image: CanvasImageSource | null): Promise<MaskCanvas | null> {
  if (!image) return null;
  const seg = await loadSegmenter();
  if (!seg) throw new Error("Background removal could not load. Check the connection and try again.");
  return segmentImage(seg, image);
}
