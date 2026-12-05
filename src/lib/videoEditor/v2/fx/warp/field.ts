// Retouch (fx) — champ de déformation : portage 1:1 du `Field` de l'éditeur photo
// (PE L785-939), en unités V (grand côté = V_LONG = 1280), cellule = V_LONG/res
// (res = FIELD_RES_V = 320 → 4 V ; res = 400 pour la parité avec PE).
//
// Le point de sortie q montre la source en q + D(q). Une opération (apply) fixe le
// décalage o « où q regarde maintenant » et compose : D_new(q) = D_old(q + o·f) + o·f
// (f = 1 − protection). Nouveaux : scale2 (échelle anisotrope dans un repère tourné,
// pour le visage), metrics (det / cisaillement), lerpFrom, composeWith.
// `untangle` est porté tel quel mais SERT SEULEMENT D'ORACLE AUX TESTS : il ne tourne
// jamais image par image (la relaxation itérative « saute » d'une image à l'autre) —
// les gains anti-plis (guard.ts) le remplacent.

import { FIELD_RES_V, type FieldMetrics } from "../types";
import { clamp } from "../math/pchip";

/** Décroissance radiale (1 − t²)², nulle au-delà de t = 1 (PE falloff). */
export function falloff(t: number): number {
  if (t >= 1) return 0;
  const u = 1 - t * t;
  return u * u;
}

/** Une opération : fixe o (décalage où q regarde, relatif à l'ancienne vue) ; false = rien ici. */
export type FieldOp = (qx: number, qy: number, o: number[]) => boolean;

export class Field {
  readonly W: number;
  readonly H: number;
  readonly L: number;
  readonly res: number;
  readonly cell: number;
  readonly gw: number;
  readonly gh: number;
  readonly dx: Float32Array;
  readonly dy: Float32Array;
  // Protection et copies de travail d'apply : allouées à la demande, libérées par compact()
  // (un champ terminé ne garde que dx / dy).
  private _fr: Float32Array | null = null;
  private tx: Float32Array | null = null;
  private ty: Float32Array | null = null;

  constructor(W: number, H: number, res: number = FIELD_RES_V) {
    this.W = W; this.H = H; this.L = Math.max(W, H); this.res = res;
    this.cell = this.L / res;
    this.gw = Math.ceil(W / this.cell) + 1; this.gh = Math.ceil(H / this.cell) + 1;
    const n = this.gw * this.gh;
    this.dx = new Float32Array(n); this.dy = new Float32Array(n);
  }

  /** Protection (0..1) par nœud : les cellules protégées ne bougent pas. */
  get fr(): Float32Array {
    if (!this._fr) this._fr = new Float32Array(this.dx.length);
    return this._fr;
  }

  /** Remet tout à zéro (même état qu'un champ neuf). */
  reset(): void {
    this.dx.fill(0); this.dy.fill(0); this._fr = null; this.tx = null; this.ty = null;
  }

  /** Libère la protection et les copies de travail (le champ ne sert plus qu'à être lu). */
  compact(): this {
    this._fr = null; this.tx = null; this.ty = null;
    return this;
  }

  sampleFrom(ax: Float32Array, ay: Float32Array, x: number, y: number, out: number[]): number[] {
    const gx = clamp(x / this.cell, 0, this.gw - 1.0001), gy = clamp(y / this.cell, 0, this.gh - 1.0001);
    const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, gw = this.gw, k = j * gw + i;
    out[0] = (ax[k] * (1 - fx) + ax[k + 1] * fx) * (1 - fy) + (ax[k + gw] * (1 - fx) + ax[k + gw + 1] * fx) * fy;
    out[1] = (ay[k] * (1 - fx) + ay[k + 1] * fx) * (1 - fy) + (ay[k + gw] * (1 - fx) + ay[k + gw + 1] * fx) * fy;
    return out;
  }
  /** Déplacement (V) au point (x, y), interpolé bilinéairement. */
  sample(x: number, y: number, out: number[] = [0, 0]): number[] {
    return this.sampleFrom(this.dx, this.dy, x, y, out);
  }

  /** Une opération sur la boîte [x0,x1]×[y0,y1] (V) : fn(qx, qy, o) fixe o ; nouveau
   *  D(q) = D(q + o) + o. `margin` V = le plus grand |o|. Les cellules protégées ne bougent pas. */
  apply(x0: number, y0: number, x1: number, y1: number, margin: number, fn: FieldOp): void {
    const c = this.cell, gw = this.gw, gh = this.gh;
    const i0 = Math.max(0, Math.floor(x0 / c)), i1 = Math.min(gw - 1, Math.ceil(x1 / c));
    const j0 = Math.max(0, Math.floor(y0 / c)), j1 = Math.min(gh - 1, Math.ceil(y1 / c));
    if (i1 < i0 || j1 < j0) return;
    const m = Math.ceil(margin / c) + 2;
    const ci0 = Math.max(0, i0 - m), ci1 = Math.min(gw - 1, i1 + m), cj0 = Math.max(0, j0 - m), cj1 = Math.min(gh - 1, j1 + m);
    const tx = this.tx ?? (this.tx = new Float32Array(this.dx.length)), ty = this.ty ?? (this.ty = new Float32Array(this.dx.length));
    for (let cj = cj0; cj <= cj1; cj++) {
      const a = cj * gw + ci0, b = cj * gw + ci1 + 1;
      tx.set(this.dx.subarray(a, b), a); ty.set(this.dy.subarray(a, b), a);
    }
    const o = [0, 0], s = [0, 0], fr = this._fr;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * gw + i, qx = i * c, qy = j * c;
      const f = fr ? 1 - fr[k] : 1;
      if (f <= 0.001) continue;
      if (!fn(qx, qy, o)) continue;
      const ox = o[0] * f, oy = o[1] * f;
      this.sampleFrom(tx, ty, qx + ox, qy + oy, s);
      this.dx[k] = s[0] + ox; this.dy[k] = s[1] + oy;
    }
  }

  /** Pousser : ce qui était sous le pinceau suit le déplacement (vx, vy). */
  push(cx: number, cy: number, vx: number, vy: number, r: number, s: number): void {
    this.apply(cx - r, cy - r, cx + r, cy + r, Math.hypot(vx, vy) * s, (qx, qy, o) => {
      const w = falloff(Math.hypot(qx - cx, qy - cy) / r);
      if (!w) return false;
      o[0] = -vx * s * w; o[1] = -vy * s * w; return true;
    });
  }

  /** Échelle radiale : a > 0 agrandit, a < 0 rétrécit. */
  scale(c: readonly [number, number] | number[], r: number, a: number): void {
    const cx = c[0], cy = c[1];
    this.apply(cx - r, cy - r, cx + r, cy + r, Math.abs(a) * r, (qx, qy, o) => {
      const w = falloff(Math.hypot(qx - cx, qy - cy) / r);
      if (!w) return false;
      o[0] = -(qx - cx) * a * w; o[1] = -(qy - cy) * a * w; return true;
    });
  }

  /** Échelle anisotrope dans le repère (u, u⊥) centré en c, ellipse de demi-axes (ru, rv),
   *  décroissance (1 − r²)² : au le long de u, av le long de u⊥ (> 0 agrandit, < 0 rétrécit).
   *  `wt(qx, qy)` (facultatif) module l'intensité point par point (côté lointain du visage). */
  scale2(c: readonly [number, number] | number[], u: readonly [number, number] | number[], ru: number, rv: number, au: number, av: number, wt?: (qx: number, qy: number) => number): void {
    if (!(ru > 0) || !(rv > 0) || (!au && !av)) return;
    const cx = c[0], cy = c[1], ux = u[0], uy = u[1], vx = -uy, vy = ux, R = Math.max(ru, rv);
    this.apply(cx - R, cy - R, cx + R, cy + R, Math.max(Math.abs(au) * ru, Math.abs(av) * rv), (qx, qy, o) => {
      const rx = qx - cx, ry = qy - cy, lu = rx * ux + ry * uy, lv = rx * vx + ry * vy;
      const t2 = (lu / ru) * (lu / ru) + (lv / rv) * (lv / rv);
      if (t2 >= 1) return false;
      let w = (1 - t2) * (1 - t2);
      if (wt) w *= wt(qx, qy);
      if (!w) return false;
      const su = -lu * au * w, sv = -lv * av * w;
      o[0] = su * ux + sv * vx; o[1] = su * uy + sv * vy; return true;
    });
  }

  /** Resserrer vers un segment (centre ± axe·half) : s > 0 affine ce qui est à moins de e de l'axe. */
  squeeze(c: readonly [number, number] | number[], ax: readonly [number, number] | number[], half: number, e: number, along: number, s: number): void {
    const A0 = c[0] - ax[0] * half, A1 = c[1] - ax[1] * half, len = 2 * half, reach = 1.9 * e + along + half;
    this.apply(c[0] - reach, c[1] - reach, c[0] + reach, c[1] + reach, Math.abs(s) * e * 1.2, (qx, qy, o) => {
      const dx = qx - A0, dy = qy - A1, t = dx * ax[0] + dy * ax[1], tc = clamp(t, 0, len);
      const wa = falloff(Math.abs(t - tc) / along);
      if (!wa) return false;
      const px = dx - ax[0] * tc, py = dy - ax[1] * tc, d = Math.hypot(px, py);
      const g = d <= e ? 1 : falloff((d - e) / (0.9 * e));
      if (!g) return false;
      o[0] = px * s * g * wa; o[1] = py * s * g * wa; return true;
    });
  }

  /** Restaurer : ramène le champ vers zéro (protection ignorée). */
  restore(cx: number, cy: number, r: number, s: number): void {
    const c = this.cell, gw = this.gw;
    const i0 = Math.max(0, Math.floor((cx - r) / c)), i1 = Math.min(gw - 1, Math.ceil((cx + r) / c));
    const j0 = Math.max(0, Math.floor((cy - r) / c)), j1 = Math.min(this.gh - 1, Math.ceil((cy + r) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const w = falloff(Math.hypot(i * c - cx, j * c - cy) / r) * s;
      if (!w) continue;
      const k = j * gw + i; this.dx[k] *= 1 - w; this.dy[k] *= 1 - w;
    }
  }

  /** Zones protégées : s > 0 protège, s < 0 libère (réservé aux pinceaux suivis, phase 2). */
  protect(cx: number, cy: number, r: number, s: number): void {
    const c = this.cell, gw = this.gw;
    const i0 = Math.max(0, Math.floor((cx - r) / c)), i1 = Math.min(gw - 1, Math.ceil((cx + r) / c));
    const j0 = Math.max(0, Math.floor((cy - r) / c)), j1 = Math.min(this.gh - 1, Math.ceil((cy + r) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const w = Math.min(1, falloff(Math.hypot(i * c - cx, j * c - cy) / r) * 1.6);
      if (!w) continue;
      const k = j * gw + i; this.fr[k] = clamp(this.fr[k] + w * s, 0, 1);
    }
  }

  /** ORACLE DE TEST SEULEMENT (PE untangle, verbatim sans `pin`) : là où q → q + D(q) se plie,
   *  s'écrase (det J < 0.55) ou cisaille (> 0.4 cellule par cellule), relâche les décalages vers
   *  leurs voisins (Gauss-Seidel, 4 passes, ≤ 40 itérations). Renvoie le nombre d'itérations. */
  untangle(): number {
    const c = this.cell, gw = this.gw, gh = this.gh, dx = this.dx, dy = this.dy, fr = this._fr;
    let i0 = gw, i1 = -1, j0 = gh, j1 = -1;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = j * gw + i;
      if (Math.abs(dx[k]) > 0.01 || Math.abs(dy[k]) > 0.01) { if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
    }
    if (i1 < 0) return 0;
    i0 = Math.max(0, i0 - 3); i1 = Math.min(gw - 1, i1 + 3); j0 = Math.max(0, j0 - 3); j1 = Math.min(gh - 1, j1 + 3);
    const bw = i1 - i0 + 1, bh = j1 - j0 + 1, bad = new Uint8Array(bw * bh), grow = new Uint8Array(bw * bh);
    let it = 0;
    for (; it < 40; it++) {
      bad.fill(0);
      let nb = 0;
      for (let j2 = j0; j2 <= Math.min(j1, gh - 2); j2++) for (let i2 = i0; i2 <= Math.min(i1, gw - 2); i2++) {
        const k2 = j2 * gw + i2;
        const ax = (dx[k2 + 1] - dx[k2]) / c, by = (dx[k2 + gw] - dx[k2]) / c, cx = (dy[k2 + 1] - dy[k2]) / c, dd = (dy[k2 + gw] - dy[k2]) / c;
        if ((1 + ax) * (1 + dd) - by * cx < 0.55 || Math.abs(by) > 0.4 || Math.abs(cx) > 0.4) { bad[(j2 - j0) * bw + (i2 - i0)] = 1; nb++; }
      }
      if (!nb) break;
      grow.fill(0);
      for (let b = 0; b < bw * bh; b++) if (bad[b]) {
        const bi = b % bw, bj = (b - bi) / bw;
        for (let v = -2; v <= 3; v++) for (let u = -2; u <= 3; u++) { const gi = bi + u, gj = bj + v; if (gi >= 0 && gj >= 0 && gi < bw && gj < bh) grow[gj * bw + gi] = 1; }
      }
      for (let sw = 0; sw < 4; sw++) for (let b2 = 0; b2 < bw * bh; b2++) {
        if (!grow[b2]) continue;
        const i3 = i0 + b2 % bw, j3 = j0 + ((b2 - (b2 % bw)) / bw), k3 = j3 * gw + i3, w = fr ? 1 - fr[k3] : 1;
        if (w <= 0) continue;
        const kl = i3 > 0 ? k3 - 1 : k3, kr = i3 < gw - 1 ? k3 + 1 : k3, ku = j3 > 0 ? k3 - gw : k3, kd = j3 < gh - 1 ? k3 + gw : k3;
        dx[k3] += w * ((dx[kl] + dx[kr] + dx[ku] + dx[kd]) / 4 - dx[k3]);
        dy[k3] += w * ((dy[kl] + dy[kr] + dy[ku] + dy[kd]) / 4 - dy[k3]);
      }
    }
    return it;
  }

  used(): boolean {
    for (let k = 0; k < this.dx.length; k++) if (this.dx[k] !== 0 || this.dy[k] !== 0) return true;
    return false;
  }
  anyProtect(): boolean {
    const fr = this._fr;
    if (fr) for (let k = 0; k < fr.length; k++) if (fr[k] > 0) return true;
    return false;
  }

  /** Format d'envoi : déplacement en uv (dx / W, dy / H), entrelacé par nœud. */
  packed(out: Float32Array = new Float32Array(this.dx.length * 2)): Float32Array {
    for (let k = 0; k < this.dx.length; k++) { out[2 * k] = this.dx[k] / this.W; out[2 * k + 1] = this.dy[k] / this.H; }
    return out;
  }

  /** det minimal, cisaillement maximal (différences avant par cellule, comme untangle),
   *  déplacement maximal (V). Le champ seul : minRowDeriv = 1. */
  metrics(): FieldMetrics {
    return gridMetrics(this.dx, this.dy, this.gw, this.gh, this.cell);
  }

  /** this ← a + (b − a)·t (mêmes grilles). */
  lerpFrom(a: Field, b: Field, t: number): this {
    for (let k = 0; k < this.dx.length; k++) {
      this.dx[k] = a.dx[k] + (b.dx[k] - a.dx[k]) * t;
      this.dy[k] = a.dy[k] + (b.dy[k] - a.dy[k]) * t;
    }
    return this;
  }

  /** Composition avec un champ INTÉRIEUR (même grille) : D(s) ← gO·D(s) + gI·inner(s + gO·D(s)).
   *  this est l'opération extérieure (appliquée d'abord en partant du point de sortie). */
  composeWith(inner: Field, gOuter = 1, gInner = 1): this {
    const c = this.cell, gw = this.gw, s = [0, 0];
    for (let j = 0; j < this.gh; j++) for (let i = 0; i < gw; i++) {
      const k = j * gw + i, ox = gOuter * this.dx[k], oy = gOuter * this.dy[k];
      inner.sample(i * c + ox, j * c + oy, s);
      this.dx[k] = ox + gInner * s[0]; this.dy[k] = oy + gInner * s[1];
    }
    return this;
  }
}

/** Métriques d'une grille de déplacements (V) par différences avant sur chaque cellule. */
export function gridMetrics(dx: ArrayLike<number>, dy: ArrayLike<number>, gw: number, gh: number, cell: number): FieldMetrics {
  let minDet = 1, maxShear = 0, maxDisp = 0;
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const k = j * gw + i;
    const d2 = dx[k] * dx[k] + dy[k] * dy[k];
    if (d2 > maxDisp) maxDisp = d2;
    if (i >= gw - 1 || j >= gh - 1) continue;
    const ax = (dx[k + 1] - dx[k]) / cell, by = (dx[k + gw] - dx[k]) / cell, cx = (dy[k + 1] - dy[k]) / cell, dd = (dy[k + gw] - dy[k]) / cell;
    const det = (1 + ax) * (1 + dd) - by * cx;
    if (det < minDet) minDet = det;
    const sh = Math.max(Math.abs(by), Math.abs(cx));
    if (sh > maxShear) maxShear = sh;
  }
  return { minDet, maxShear, maxDispV: Math.sqrt(maxDisp), minRowDeriv: 1 };
}
