// Retouch (fx) — envoi de l'image source au GPU (spec §10.2, D11).
//
// Politique :
//   - média brut (srcRect = média entier) : l'image ENTIÈRE est envoyée (les déformations
//     peuvent lire hors du recadrage du clip), texRect = {0, 0, 1, 1} ;
//   - canvas d'incrustation ou de détourage : seulement `sourceCrop`, texRect = srcRect ;
//   - vidéo (<video>, VideoFrame) et <img> : copie 2D d'abord (OffscreenCanvas « srgb ») puis
//     texImage2D/texSubImage2D : même conversion des couleurs (et même rendu HDR) que le
//     drawImage classique, donc allumer la retouche ne décale jamais les couleurs
//     (FX_CALIBRATION.directVideoUpload permettra plus tard l'envoi direct d'une vidéo SDR) ;
//   - canvas / ImageBitmap pris en entier, sans réduction : envoi direct ;
//   - réduction s = min(1, 2·max(sortie/région), 4096/max(W,H), MAX_TEXTURE/max(W,H)) ;
//   - texel de référence refTexel = max(1, petit côté/1080), lodRef = log2(refTexel) ;
//   - alpha prémultiplié à l'envoi pour toutes les sources (sans effet sur une vidéo opaque) ;
//   - source sans CORS : la copie 2D est « tainted », l'envoi lève SecurityError → raison
//     « tainted » (et la copie est remplacée : un canvas sali le reste). La souillure est
//     retenue pour (objet source, src, crossOrigin) : tant qu'ils ne changent pas, « tainted »
//     est rendu tout de suite (ni nouvelle copie, ni drawImage, ni exception à chaque image) ;
//     refreshMedia change src, donc le nouvel essai se fait seul ;
//   - même (clé, objet source, frameTime, recadrage) que l'appel précédent : pas de renvoi
//     (vidéos, images et bitmaps seulement ; un canvas peut changer de contenu à l'identique).
//     Une <video> en cours de seek (ou readyState < 2) montre encore l'image d'avant : son
//     envoi n'est jamais réutilisé (après « seeked », le même frameTime renvoie la bonne image) ;
//   - budget : l'entrée `src:` compte la texture ET la copie 2D (même taille, souvent sur le
//     GPU) ; l'éviction libère les deux. Une clé inutilisée depuis SLOT_IDLE_FRAMES rendus est
//     oubliée (sweep : clips supprimés, découpés, sans retouche).
// Mipmaps seulement s'il faut réduire (empreinte > 1.35) ou lire au niveau lodRef > 0.

import { FX_CALIBRATION, type NRect, type PxRect } from "../types";
import type { GpuBudget } from "./context";

export interface UploadedSource {
  tex: WebGLTexture;
  texW: number;
  texH: number;
  /** Partie du média couverte par la texture (uv du média). */
  texRect: NRect;
  mipped: boolean;
}

export type UploadOutcome = { ok: true; src: UploadedSource; reused: boolean } | { ok: false; reason: "tainted" | "not-ready" };

interface SlotState {
  tex: WebGLTexture | null;
  w: number;
  h: number;
  mipped: boolean;
  copy: OffscreenCanvas | HTMLCanvasElement | null;
  copyCtx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  ident: unknown;
  sig: string;
  texRect: NRect;
  epoch: number;
  /** Souillure retenue (source sans CORS) : même objet et même étiquette → « tainted » direct. */
  taint: { src: unknown; tag: string } | null;
  /** Numéro du dernier rendu qui a lu cette clé (sweep). */
  used: number;
}

/** Rendus sans lecture après lesquels une clé est oubliée (texture et copie 2D libérées). */
export const SLOT_IDLE_FRAMES = 600;

/** Rend la copie 2D (sa mémoire, souvent sur le GPU, part tout de suite : Safari attend sinon le GC). */
function releaseCopy(st: SlotState): void {
  const c = st.copy;
  st.copy = null;
  st.copyCtx = null;
  if (c) { try { c.width = 1; c.height = 1; } catch { /* rien */ } }
}

/** Taille intrinsèque d'une source (px, orientation d'affichage). */
export function sourceSize(src: CanvasImageSource): { w: number; h: number } {
  const s = src as unknown as Record<string, unknown>;
  const pick = (a: string, b: string): { w: number; h: number } | null => {
    const w = Number(s[a]), h = Number(s[b]);
    return w > 0 && h > 0 ? { w, h } : null;
  };
  return pick("videoWidth", "videoHeight") ?? pick("displayWidth", "displayHeight") ?? pick("naturalWidth", "naturalHeight") ?? pick("width", "height") ?? { w: 0, h: 0 };
}

function isCanvasLike(src: CanvasImageSource): boolean {
  return (typeof HTMLCanvasElement !== "undefined" && src instanceof HTMLCanvasElement)
    || (typeof OffscreenCanvas !== "undefined" && src instanceof OffscreenCanvas)
    || (typeof ImageBitmap !== "undefined" && src instanceof ImageBitmap);
}
function isVideo(src: CanvasImageSource): boolean {
  return (typeof HTMLVideoElement !== "undefined" && src instanceof HTMLVideoElement)
    || (typeof VideoFrame !== "undefined" && src instanceof VideoFrame);
}
/** Une <video> qui n'a pas encore l'image demandée : en seek (elle montre l'image d'avant)
 *  ou sans image courante (readyState < HAVE_CURRENT_DATA). Ce qu'on en lit ne se garde pas. */
export function unsettledVideo(src: CanvasImageSource): boolean {
  if (typeof HTMLVideoElement === "undefined" || !(src instanceof HTMLVideoElement)) return false;
  return src.seeking || src.readyState < 2;
}

/** Étiquette de l'origine d'une source (src, currentSrc, crossOrigin) : change au rechargement. */
function sourceTag(src: CanvasImageSource): string {
  const o = src as unknown as { currentSrc?: unknown; src?: unknown; crossOrigin?: unknown };
  return `${String(o.currentSrc ?? "")}|${String(o.src ?? "")}|${String(o.crossOrigin ?? "")}`;
}

/** Le contenu d'un objet source peut-il changer sans que l'objet change ? (canvas) */
function mutable(src: CanvasImageSource): boolean {
  return (typeof HTMLCanvasElement !== "undefined" && src instanceof HTMLCanvasElement)
    || (typeof OffscreenCanvas !== "undefined" && src instanceof OffscreenCanvas);
}

function makeCopy(w: number, h: number): { c: OffscreenCanvas | HTMLCanvasElement; ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D } | null {
  const opts = { alpha: true, colorSpace: "srgb", willReadFrequently: false } as CanvasRenderingContext2DSettings;
  try {
    if (typeof OffscreenCanvas !== "undefined") {
      const c = new OffscreenCanvas(w, h);
      const ctx = c.getContext("2d", opts) as OffscreenCanvasRenderingContext2D | null;
      if (ctx) return { c, ctx };
    }
  } catch { /* repli DOM */ }
  try {
    if (typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d", opts);
      if (ctx) return { c, ctx };
    }
  } catch { /* rien */ }
  return null;
}

const isSecurityError = (e: unknown): boolean => !!e && typeof e === "object" && ((e as { name?: string }).name === "SecurityError" || /secur|cross-origin|tainted/i.test(String((e as { message?: string }).message)));

export interface UploadRequest {
  key: string;
  source: CanvasImageSource;
  sourceCrop: PxRect;
  srcRect: NRect;
  /** Région du calque (uv du média) et taille de sortie (pour la réduction). */
  region: NRect;
  out: { w: number; h: number };
  /** Zoom de stabilisation (la sortie lit une zone plus petite). */
  zoom: number;
  frameTime: number;
  maxTexture: number;
  /** Mipmaps voulus (réduction ou débruitage à lodRef > 0) : décidé après la taille connue. */
  wantMips: (texW: number, texH: number, texRect: NRect) => boolean;
  epoch: number;
  /** Numéro du rendu (horloge du budget) : sert au sweep des clés inutilisées. */
  frame?: number;
}

const FULL: NRect = { x: 0, y: 0, w: 1, h: 1 };
const isFull = (r: NRect): boolean => Math.abs(r.x) < 1e-6 && Math.abs(r.y) < 1e-6 && Math.abs(r.w - 1) < 1e-6 && Math.abs(r.h - 1) < 1e-6;

export class SourceUploader {
  private slots = new Map<string, SlotState>();
  constructor(private gl: WebGL2RenderingContext, private budget: GpuBudget) {}

  upload(r: UploadRequest): UploadOutcome {
    const gl = this.gl;
    const nat = sourceSize(r.source);
    if (!(nat.w > 0 && nat.h > 0)) return { ok: false, reason: "not-ready" };
    const raw = isFull(r.srcRect);
    // Rectangle lu dans la source (px) et partie du média qu'il couvre.
    const crop: PxRect = raw ? { sx: 0, sy: 0, sw: nat.w, sh: nat.h } : {
      sx: Math.max(0, r.sourceCrop.sx), sy: Math.max(0, r.sourceCrop.sy),
      sw: Math.max(1, Math.min(nat.w - Math.max(0, r.sourceCrop.sx), r.sourceCrop.sw)),
      sh: Math.max(1, Math.min(nat.h - Math.max(0, r.sourceCrop.sy), r.sourceCrop.sh)),
    };
    const texRect = raw ? FULL : r.srcRect;
    const z = r.zoom > 0 ? r.zoom : 1;
    const need = 2 * Math.max((r.out.w * texRect.w * z) / Math.max(1e-6, r.region.w * crop.sw), (r.out.h * texRect.h * z) / Math.max(1e-6, r.region.h * crop.sh));
    const big = Math.max(crop.sw, crop.sh);
    const s = Math.min(1, need, 4096 / big, r.maxTexture / big);
    const tw = Math.max(1, Math.round(crop.sw * s)), th = Math.max(1, Math.round(crop.sh * s));
    let st = this.slots.get(r.key);
    if (st && st.epoch !== r.epoch) { releaseCopy(st); this.slots.delete(r.key); st = undefined; }
    if (!st) {
      st = { tex: null, w: 0, h: 0, mipped: false, copy: null, copyCtx: null, ident: null, sig: "", texRect, epoch: r.epoch, taint: null, used: 0 };
      this.slots.set(r.key, st);
    }
    st.used = r.frame ?? st.used;
    const isMutable = mutable(r.source);
    // Même source souillée qu'à l'appel précédent (ni rechargée ni remplacée) : inutile de réessayer.
    if (st.taint && st.taint.src === r.source && st.taint.tag === sourceTag(r.source)) return { ok: false, reason: "tainted" };
    const sig = `${r.frameTime}|${crop.sx},${crop.sy},${crop.sw},${crop.sh}|${tw}x${th}|${texRect.x},${texRect.y},${texRect.w},${texRect.h}`;
    const unsettled = unsettledVideo(r.source);
    const wantMips = r.wantMips(tw, th, texRect);
    if (st.tex && st.ident === r.source && st.sig === sig && !isMutable && !unsettled) {
      this.budget.touch(`src:${r.key}`);
      if (wantMips && !st.mipped) this.mips(st, true);
      return { ok: true, src: { tex: st.tex, texW: st.w, texH: st.h, texRect: st.texRect, mipped: st.mipped }, reused: true };
    }
    const fullCrop = crop.sx === 0 && crop.sy === 0 && crop.sw === nat.w && crop.sh === nat.h;
    const direct = s === 1 && fullCrop && (isCanvasLike(r.source) || (FX_CALIBRATION.directVideoUpload && isVideo(r.source)));
    let pixels: TexImageSource;
    if (direct) {
      pixels = r.source as TexImageSource;
      if (st.copy) releaseCopy(st);
    } else {
      if (!st.copy || st.copy.width !== tw || st.copy.height !== th) {
        if (st.copy && st.copy.width >= 1) { st.copy.width = tw; st.copy.height = th; }
        else {
          const m = makeCopy(tw, th);
          if (!m) return { ok: false, reason: "not-ready" };
          st.copy = m.c; st.copyCtx = m.ctx;
        }
      }
      const ctx = st.copyCtx!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "copy";
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      try {
        ctx.drawImage(r.source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, tw, th);
      } catch (e) {
        if (isSecurityError(e)) return this.tainted(st, r.source, isMutable);
        return { ok: false, reason: "not-ready" };
      }
      ctx.globalCompositeOperation = "source-over";
      pixels = st.copy as TexImageSource;
    }
    const sameSize = !!st.tex && st.w === tw && st.h === th;
    if (!st.tex) st.tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, st.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    try {
      if (sameSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    } catch (e) {
      if (isSecurityError(e)) return this.tainted(st, r.source, isMutable);
      return { ok: false, reason: "not-ready" };
    } finally {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // Vidéo pas encore posée sur l'image demandée : ces pixels-là ne se réutilisent pas.
    st.w = tw; st.h = th; st.texRect = texRect; st.ident = r.source; st.sig = unsettled ? "" : sig; st.taint = null;
    this.mips(st, wantMips);
    const tex = st.tex;
    const copyBytes = st.copy ? st.copy.width * st.copy.height * 4 : 0;
    this.budget.track(`src:${r.key}`, Math.round(tw * th * 4 * (st.mipped ? 4 / 3 : 1)) + copyBytes, () => {
      gl.deleteTexture(tex);
      const cur = this.slots.get(r.key);
      if (cur && cur.tex === tex) { cur.tex = null; cur.ident = null; cur.sig = ""; releaseCopy(cur); }
    });
    return { ok: true, src: { tex: st.tex, texW: tw, texH: th, texRect, mipped: st.mipped }, reused: false };
  }

  /** Niveau 0 à jour : régénère la pyramide si elle est voulue, sinon ne lit que le niveau 0. */
  private mips(st: SlotState, want: boolean): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, st.tex);
    if (want) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    st.mipped = want;
  }

  /** Source sans CORS : la copie salie est jetée, la souillure retenue (sauf canvas, mutable). */
  private tainted(st: SlotState, src: CanvasImageSource, isMutable: boolean): UploadOutcome {
    releaseCopy(st);
    st.ident = null; st.sig = "";
    st.taint = isMutable ? null : { src, tag: sourceTag(src) };
    return { ok: false, reason: "tainted" };
  }

  /** Oublie la source d'une clé (calque retiré). */
  drop(key: string): void {
    this.budget.drop(`src:${key}`);
    const st = this.slots.get(key);
    if (st) releaseCopy(st);
    this.slots.delete(key);
  }

  /** Libère les sources des clés qui vérifient `pred` (trim : les clés d'aperçu). */
  dropWhere(pred: (key: string) => boolean): void {
    for (const k of [...this.slots.keys()]) if (pred(k)) this.drop(k);
  }

  /** Oublie les clés qu'aucun rendu n'a lues depuis `idle` rendus (texture et copie libérées). */
  sweep(frame: number, idle: number = SLOT_IDLE_FRAMES): void {
    for (const [k, st] of [...this.slots]) if (frame - st.used > idle) this.drop(k);
  }

  /** Clés suivies (tests, journal). */
  keys(): string[] {
    return [...this.slots.keys()];
  }

  /** Contexte perdu : poignées mortes (les copies 2D restent). */
  forget(): void {
    for (const st of this.slots.values()) { st.tex = null; st.ident = null; st.sig = ""; st.mipped = false; }
  }
}
