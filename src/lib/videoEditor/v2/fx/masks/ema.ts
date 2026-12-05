// Retouch (fx) — lissage temporel des masques vivants (spec §9), identique dans l'aperçu
// et à l'export : moyenne exponentielle de constante 0.05 s, indépendante de la cadence
// des calculs (α = 1 − exp(−Δt/0.05), Δt en temps SOURCE).
//   - Δt = 0 (même image, ex. export 60 i/s d'une source 30 i/s) : masque réutilisé, pas de mise à jour ;
//   - Δt < 0 (retour en arrière), Δt > 0.5 s, autre élément ou autre taille : remise à zéro ;
//   - avant le mélange, l'état précédent est recalé par le mouvement du sujet (MaskMotion,
//     V → V, converti en pixels du masque) : un masque de 0.1 s ne « traîne » pas.
// Pur, sans DOM (≈ 0.5 ms pour 256² sur le processeur).

import { V_LONG, type Affine2x3, type LiveMask, type MaskMotion } from "../types";

export const EMA_TAU = 0.05;
export const EMA_RESET_GAP = 0.5;

/** Poids du nouveau masque pour un écart Δt (s). */
export function emaAlpha(dt: number): number {
  return dt > 0 ? 1 - Math.exp(-dt / EMA_TAU) : 0;
}

/** Inverse d'une affine (ordre setTransform), ou null. */
export function invertAffine(m: Affine2x3): Affine2x3 | null {
  const [a, b, c, d, e, f] = m, det = a * d - b * c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const ia = d / det, ib = -b / det, ic = -c / det, id = a / det;
  return [ia, ib, ic, id, -(ia * e + ic * f), -(ib * e + id * f)];
}

/** Recale un plan RGBA (float 0..1 ou octets) par une affine V → V : sortie(x) = entrée(M⁻¹ x), en
 *  pixels du masque (grand côté = w ou h ↔ V_LONG). Bords prolongés. */
export function warpPlanes(src: Float32Array | Uint8Array, w: number, h: number, motion: Affine2x3, out: Float32Array | Uint8Array): boolean {
  const s = Math.max(w, h) / V_LONG;
  const inv = invertAffine([motion[0], motion[1], motion[2], motion[3], motion[4] * s, motion[5] * s]);
  if (!inv) return false;
  const [a, b, c, d, e, f] = inv;
  const isU8 = out instanceof Uint8Array;
  for (let y = 0; y < h; y++) {
    const yc = y + 0.5;
    for (let x = 0; x < w; x++) {
      const xc = x + 0.5;
      const sx = a * xc + c * yc + e - 0.5, sy = b * xc + d * yc + f - 0.5;
      const fx = sx < 0 ? 0 : sx > w - 1 ? w - 1 : sx, fy = sy < 0 ? 0 : sy > h - 1 ? h - 1 : sy;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      const i00 = 4 * (y0 * w + x0), i10 = 4 * (y0 * w + x1), i01 = 4 * (y1 * w + x0), i11 = 4 * (y1 * w + x1), o = 4 * (y * w + x);
      for (let ch = 0; ch < 4; ch++) {
        const v = (src[i00 + ch] * (1 - tx) + src[i10 + ch] * tx) * (1 - ty) + (src[i01 + ch] * (1 - tx) + src[i11 + ch] * tx) * ty;
        out[o + ch] = isU8 ? Math.round(v) : v;
      }
    }
  }
  return true;
}

interface State { t: number; w: number; h: number; acc: Float32Array; item: string | undefined; version: number; out: LiveMask }

/** États EMA par calque (layerKey). */
export class MaskEma {
  private states = new Map<string, State>();
  private version = 0;

  /** Nouveau masque brut (RGBA8) à l'instant source t ; renvoie le masque lissé. */
  update(key: string, t: number, raw: { w: number; h: number; data: Uint8Array }, o: { item?: string; motion?: MaskMotion | null } = {}): LiveMask {
    const st = this.states.get(key);
    const n = raw.w * raw.h * 4;
    if (st && st.w === raw.w && st.h === raw.h && st.item === o.item) {
      const dt = t - st.t;
      if (dt === 0) return st.out;
      if (dt > 0 && dt <= EMA_RESET_GAP) {
        // Recalage de l'état précédent sur le sujet, puis mélange.
        const m = o.motion ? o.motion(st.t, t) : null;
        if (m) { const tmp = new Float32Array(n); if (warpPlanes(st.acc, raw.w, raw.h, m, tmp)) st.acc = tmp; }
        const al = emaAlpha(dt), acc = st.acc, d = raw.data;
        for (let i = 0; i < n; i++) acc[i] += al * (d[i] / 255 - acc[i]);
        st.t = t;
        st.version = ++this.version;
        st.out = this.emit(st);
        return st.out;
      }
    }
    // Remise à zéro : le masque brut fait foi.
    const acc = new Float32Array(n);
    for (let i = 0; i < n; i++) acc[i] = raw.data[i] / 255;
    const ns: State = { t, w: raw.w, h: raw.h, acc, item: o.item, version: ++this.version, out: null as unknown as LiveMask };
    ns.out = this.emit(ns);
    this.states.set(key, ns);
    return ns.out;
  }

  private emit(st: State): LiveMask {
    const data = new Uint8Array(st.acc.length);
    for (let i = 0; i < data.length; i++) { const v = st.acc[i] * 255; data[i] = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v); }
    return { w: st.w, h: st.h, data, t: st.t, version: st.version };
  }

  /** Dernier masque lissé du calque (null si aucun). */
  get(key: string): LiveMask | null {
    return this.states.get(key)?.out ?? null;
  }

  /** Valeur interne (0..1, flottante) d'un canal à un pixel — tests et banc. */
  value(key: string, i: number): number {
    return this.states.get(key)?.acc[i] ?? NaN;
  }

  reset(key?: string): void {
    if (key == null) this.states.clear();
    else this.states.delete(key);
  }
}
