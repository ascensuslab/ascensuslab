// Retouch (fx) — lignes droites du fond (montants de porte, bords de miroir, barreaux…)
// par plan, jamais par image (spec §6.4 « Background lines ») : les marges du corps
// s'arrêtent avant elles (règle PE m = max(bord + 1.5, dv − 2), appliquée dans temporal.ts).
//   1. jusqu'à 9 échantillons de forme répartis sur le plan, en gris 360 px + masque de la
//      personne ;
//   2. écart médian du fond (masque dilaté < 0.5) entre eux < 0.06 → plan FIXE : plaque de
//      fond médiane par pixel (la personne ignorée), Hough de PE une fois sur la plaque,
//      lignes figées pour le plan (celles cachées derrière le corps restent protégées) ;
//   3. sinon : Hough sur un échantillon de forme sur 5, une ligne n'est gardée que si elle
//      est retrouvée (le long de son tracé, règle « support » de PE) dans au moins 60 % des
//      échantillons de forme à ± 0.4 s ;
//   4. format PE [x à y0, y0, y1, pente dx/dy] en V, au plus 80 par plan.
// Le Hough est porté de PE (L1652-1738) sur la grille de 360 px : la zone de recherche suit
// le torse (T, sw) ; les constantes en pixels de PE (fenêtre de vote de 3 px, dédoublonnage à
// 4 px, bandes d'au moins 20 lignes) restent en pixels de la grille, car elles décrivent la
// structure du vote et non une taille physique. Pur, sans DOM ; mémoire bornée (anneau de
// ±0.4 s et réserve d'au plus RESERVE_MAX vignettes pour les plaques).

import type { Vec2 } from "../types";
import { boxMean } from "./masks-cpu";

export const LINE_GRID = 360;
const MAX_LINES = 80;
const RESERVE_MAX = 64;
const VOTE_WIN = 0.4;
const VOTE_FRAC = 0.6;
const STATIC_DIFF = 0.06;

/** Une vignette d'échantillon de forme sur la grille de 360 px. */
export interface LineFrame {
  k: number;
  t: number;
  w: number;
  h: number;
  /** Gris 0..1. */
  gray: Float32Array;
  /** Personne (silhouette nette) 0..1. */
  M: Float32Array;
  /** Cheveux 0..1, ou null. */
  hair: Float32Array | null;
  /** Torse (V). */
  S: Vec2;
  Hc: Vec2;
  T: number;
  sw: number;
}

/** Réduit des plans aw×ah (RGBA pour le gris, 0..1 pour les masques) vers la grille de 360 px (moyenne de boîte). */
export function toLineGrid(rgba: ArrayLike<number>, M: ArrayLike<number>, hair: ArrayLike<number> | null, aw: number, ah: number): { w: number; h: number; gray: Float32Array; M: Float32Array; hair: Float32Array | null } {
  const k = Math.min(1, LINE_GRID / Math.max(aw, ah));
  const w = Math.max(1, Math.round(aw * k)), h = Math.max(1, Math.round(ah * k));
  const gray = new Float32Array(w * h), m = new Float32Array(w * h), hr = hair ? new Float32Array(w * h) : null;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * ah / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * ah / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * aw / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * aw / w));
      let g = 0, mm = 0, hh = 0, c = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const i = yy * aw + xx;
        g += 0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2];
        mm += M[i];
        if (hair) hh += hair[i];
        c++;
      }
      gray[y * w + x] = g / c / 255; m[y * w + x] = mm / c;
      if (hr) hr[y * w + x] = hh / c;
    }
  }
  return { w, h, gray, M: m, hair: hr };
}

/** Hough de PE (bandes horizontales qui se chevauchent, vote sur les pentes, polarité, suivi
 *  haut / bas) sur une vignette ; lignes en V. */
export function houghLines(f: LineFrame, W: number, H: number): number[][] {
  const { w, h, gray, M } = f;
  const kv = Math.max(w, h) / Math.max(W, H);               // px de grille par V
  const dL = Math.max(w, h);
  const S: Vec2 = [f.S[0] * kv, f.S[1] * kv], Hc: Vec2 = [f.Hc[0] * kv, f.Hc[1] * kv], T = f.T * kv, sw = f.sw * kv;
  const lines: number[][] = [];
  const yA = Math.max(1, Math.floor(Math.min(S[1], Hc[1]) - 0.15 * T)), yB = Math.min(h - 2, Math.ceil(Math.max(S[1], Hc[1]) + 0.6 * T));
  const xA = Math.max(2, Math.floor(Math.min(S[0], Hc[0]) - 1.8 * sw)), xB = Math.min(w - 3, Math.ceil(Math.max(S[0], Hc[0]) + 1.8 * sw));
  if (yB - yA < 10 || xB - xA < 10) return lines;
  const NS = 31, S0 = -0.6, DS = 0.04, hb = Math.max(20, Math.round(0.3 * T)), xw = xB - xA + 1;
  // Les cheveux (avec une marge : mèches) ne sont jamais une ligne.
  const hairNear = f.hair ? boxMean(f.hair, w, h, Math.max(2, Math.round(0.008 * dL))) : null;
  // Pixels de bord (maxima du gradient horizontal dans le fond), une fois, avec leur polarité.
  const edge: number[] = [];
  for (let y = yA; y <= yB; y += 2) {
    for (let x = xA; x <= xB; x++) {
      const i0 = y * w + x;
      if (M[i0] > 0.12 || M[i0 - 2] > 0.12 || M[i0 + 2] > 0.12 || (hairNear && hairNear[i0] > 0.08)) continue;
      const gs = gray[i0 + 1] - gray[i0 - 1], gx = Math.abs(gs);
      if (gx > 0.04 && gx >= Math.abs(gray[i0] - gray[i0 - 2]) && gx >= Math.abs(gray[i0 + 2] - gray[i0])) edge.push(x, y, gs > 0 ? 0 : 1);
    }
  }
  const cnt = new Uint16Array(2 * NS * xw), bandLines: number[][] = [];
  const near = 4;
  for (let y0 = yA; y0 + hb <= yB + hb / 2; y0 += Math.max(1, Math.round(hb / 2))) {
    const y1 = Math.min(yB, y0 + hb), rows = Math.floor((y1 - y0) / 2) + 1;
    if (rows < 8) continue;
    cnt.fill(0);
    for (let e = 0; e < edge.length; e += 3) {
      const ex = edge[e], ey = edge[e + 1], off = edge[e + 2] * NS * xw;
      if (ey < y0 || ey > y1) continue;
      for (let si = 0; si < NS; si++) { const x0 = Math.round(ex - (S0 + si * DS) * (ey - y0)) - xA; if (x0 >= 0 && x0 < xw) cnt[off + si * xw + x0]++; }
    }
    // Pics : ≥ 60 % des lignes de la bande sur une droite (3 px de large, une polarité), meilleure pente par place.
    const found: [number, number, number, number][] = [];
    for (let si2 = 0; si2 < 2 * NS; si2++) for (let xx = 1; xx < xw - 1; xx++) {
      const kq = si2 * xw + xx, c3 = cnt[kq - 1] + cnt[kq] + cnt[kq + 1];
      if (c3 >= 0.6 * rows && cnt[kq] >= cnt[kq - 1] && cnt[kq] >= cnt[kq + 1]) found.push([c3, xx + xA, si2 % NS, cnt[kq]]);
    }
    // À égalité (grille de 360 px : plusieurs pentes voisines tiennent dans la fenêtre de 3 px), la pente
    // dont la case centrale vote le plus, puis la plus proche de la verticale (tri stable de PE sinon).
    found.sort((u, v) => v[0] - u[0] || v[3] - u[3] || Math.abs(S0 + u[2] * DS) - Math.abs(S0 + v[2] * DS));
    const kept: number[][] = [];
    for (const fd of found) {
      const sl = S0 + fd[2] * DS, xm = fd[1] + sl * (y1 - y0) / 2;
      if (kept.some((kp2) => Math.abs(kp2[0] - xm) < near)) continue;
      kept.push([xm, sl, fd[1], y0, y1]);
    }
    // Une texture (osier, feuillage, cheveux) donne des lignes qui croisent leurs voisines à d'autres
    // pentes ; une vraie structure (barreaux, lattes, montants) court côte à côte.
    for (const kp2 of kept) {
      let cross = 0;
      for (const o2 of kept) if (o2 !== kp2 && Math.abs(o2[0] - kp2[0]) < 0.06 * T && Math.abs(o2[1] - kp2[1]) > 0.1) cross++;
      if (cross < 2) bandLines.push([kp2[2], kp2[3], kp2[4], kp2[1]]);
    }
  }
  const stepY = Math.max(10, Math.round(0.1 * T));
  const supp = (ln: number[], ya: number, yb: number): number => lineSupport(ln, ya, yb, gray, M, w, h);
  // Chaque ligne suivie vers le haut et vers le bas tant que l'image la montre (35 % des lignes par pas) ;
  // jusqu'à 2 pas cachés derrière le corps sont franchis si la ligne reparaît après.
  const follow = (ln: number[], dir: number): void => {
    const lim = dir < 0 ? Math.max(1, yA - 0.3 * T) : Math.min(h - 2, yB + 0.3 * T);
    let hid = 0;
    for (;;) {
      const y0e = dir < 0 ? ln[1] - (hid + 1) * stepY : ln[2] + hid * stepY, y1e = y0e + stepY;
      if (dir < 0 ? y0e < lim : y1e > lim) return;
      const sp = supp(ln, y0e, y1e);
      if (sp === -1 && hid < 2) { hid++; continue; }
      if (sp < 0.35) return;
      if (dir < 0) { ln[0] -= ln[3] * (ln[1] - y0e); ln[1] = y0e; } else ln[2] = y1e;
      hid = 0;
    }
  };
  for (const ln of bandLines) { follow(ln, -1); follow(ln, 1); }
  for (const ln of bandLines.slice(0, MAX_LINES)) lines.push([ln[0] / kv, ln[1] / kv, ln[2] / kv, ln[3]]);
  return lines;
}

/** Part des lignes (pas de 2) de [ya, yb] où la droite ln (px de grille) montre un bord ; −1 si elle
 *  passe entièrement derrière la personne, 0 sans assez de lignes (PE support). */
export function lineSupport(ln: number[], ya: number, yb: number, gray: Float32Array, M: Float32Array, w: number, h: number): number {
  let n = 0, tot = 0, occ = 0;
  for (let y2 = Math.max(1, Math.round(ya)); y2 <= Math.min(h - 2, Math.round(yb)); y2 += 2) {
    const xc = ln[0] + ln[3] * (y2 - ln[1]);
    if (xc >= 0 && xc < w && M[y2 * w + Math.round(xc)] > 0.5) { occ++; continue; }
    tot++;
    for (let dxp = -1; dxp <= 1; dxp++) {
      const x2 = Math.round(xc) + dxp;
      if (x2 < 2 || x2 > w - 3) continue;
      const i2 = y2 * w + x2;
      if (M[i2] > 0.3) continue;
      const gx2 = Math.abs(gray[i2 + 1] - gray[i2 - 1]);
      if (gx2 > 0.035 && gx2 >= Math.abs(gray[i2] - gray[i2 - 2]) && gx2 >= Math.abs(gray[i2 + 2] - gray[i2])) { n++; break; }
    }
  }
  return tot >= 3 ? n / tot : occ ? -1 : 0;
}

/** Deux lignes (V) identiques à la tolérance de la spec : |Δpente| < 0.04, |Δx à mi-hauteur| < 1.5 % de W. */
export function sameLine(a: ArrayLike<number>, b: ArrayLike<number>, W: number): boolean {
  if (Math.abs(a[3] - b[3]) >= 0.04) return false;
  const ym = (Math.max(a[1], b[1]) + Math.min(a[2], b[2])) / 2;
  const xa = a[0] + a[3] * (ym - a[1]), xb = b[0] + b[3] * (ym - b[1]);
  return Math.abs(xa - xb) < 0.015 * W;
}

/** Fusionne des lignes (V) proches : la plus longue reste, son étendue verticale couvre l'union. */
export function mergeLines(all: number[][], W: number): number[][] {
  const sorted = all.slice().sort((p, q) => (q[2] - q[1]) - (p[2] - p[1]) || p[0] - q[0]);
  const out: number[][] = [];
  for (const ln of sorted) {
    const hit = out.find((o) => sameLine(o, ln, W));
    if (!hit) { out.push(ln.slice()); continue; }
    if (ln[1] < hit[1]) { hit[0] -= hit[3] * (hit[1] - ln[1]); hit[1] = ln[1]; }
    if (ln[2] > hit[2]) hit[2] = ln[2];
  }
  return out.slice(0, MAX_LINES);
}

const median = (v: number[]): number => { const s = v.slice().sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Personne dilatée (≈ 3 % du grand côté) : 1 près du corps. */
function dilated(M: Float32Array, w: number, h: number): Float32Array {
  const b = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) b[i] = M[i] > 0.5 ? 1 : 0;
  const d = boxMean(b, w, h, Math.max(2, Math.round(0.03 * Math.max(w, h))));
  for (let i = 0; i < d.length; i++) d[i] = d[i] > 0.02 ? 1 : 0;
  return d;
}

/** Écart médian du fond entre deux vignettes (pixels hors des deux personnes dilatées). */
export function backgroundDiff(a: LineFrame, b: LineFrame, da: Float32Array, db: Float32Array): number {
  if (a.w !== b.w || a.h !== b.h) return Infinity;
  const v: number[] = [];
  for (let i = 0; i < a.gray.length; i += 3) if (da[i] < 0.5 && db[i] < 0.5) v.push(Math.abs(a.gray[i] - b.gray[i]));
  return v.length >= 64 ? median(v) : Infinity;
}

/** Plaque de fond médiane (personne ignorée) d'un plan fixe. Un pixel n'entre dans la plaque que s'il
 *  montre le fond dans au moins un tiers des vignettes (2 au moins) : un masque raté sur une image ne
 *  fait pas passer un bout de vêtement ou de bras pour du fond. Ailleurs, M = 1 (jamais une ligne). */
export function backgroundPlate(frames: LineFrame[], dil: Float32Array[]): LineFrame {
  const f0 = frames[0], n = f0.w * f0.h;
  const need = Math.max(2, Math.ceil(frames.length / 3));
  const gray = new Float32Array(n), M = new Float32Array(n), hair = f0.hair ? new Float32Array(n) : null;
  const vals: number[] = [];
  for (let i = 0; i < n; i++) {
    vals.length = 0;
    let hMax = 0;
    for (let r = 0; r < frames.length; r++) {
      if (dil[r][i] < 0.5) vals.push(frames[r].gray[i]);
      if (hair && frames[r].hair) hMax = Math.max(hMax, frames[r].hair![i]);
    }
    if (vals.length >= need) { gray[i] = median(vals); M[i] = 0; }
    else { gray[i] = median(frames.map((f) => f.gray[i])); M[i] = 1; }
    if (hair) hair[i] = hMax;
  }
  const mid = (sel: (f: LineFrame) => number): number => median(frames.map(sel));
  return {
    k: f0.k, t: f0.t, w: f0.w, h: f0.h, gray, M, hair,
    S: [mid((f) => f.S[0]), mid((f) => f.S[1])], Hc: [mid((f) => f.Hc[0]), mid((f) => f.Hc[1])], T: mid((f) => f.T), sw: mid((f) => f.sw),
  };
}

/** Lignes d'une vignette de référence et les votes des vignettes voisines (temps, score par ligne :
 *  1 retrouvée, VOTE_FRAC cachée par le corps, 0 absente). */
/** Vignette compacte de la réserve (octets) : ~220 Ko au lieu de ~870 Ko en flottants. */
interface PackedFrame { k: number; t: number; w: number; h: number; gray: Uint8Array; M: Uint8Array; hair: Uint8Array | null; S: Vec2; Hc: Vec2; T: number; sw: number }
const pack = (f: LineFrame): PackedFrame => {
  const q = (a: Float32Array): Uint8Array => { const o = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) { const v = a[i] * 255; o[i] = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v); } return o; };
  return { k: f.k, t: f.t, w: f.w, h: f.h, gray: q(f.gray), M: q(f.M), hair: f.hair ? q(f.hair) : null, S: f.S, Hc: f.Hc, T: f.T, sw: f.sw };
};
const unpack = (p: PackedFrame): LineFrame => {
  const f = (a: Uint8Array): Float32Array => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] / 255; return o; };
  return { k: p.k, t: p.t, w: p.w, h: p.h, gray: f(p.gray), M: f(p.M), hair: p.hair ? f(p.hair) : null, S: p.S, Hc: p.Hc, T: p.T, sw: p.sw };
};

interface RefLines { t: number; k: number; lines: number[][]; votes: { t: number; v: Float32Array }[] }

/** Collecte en flux (pendant l'analyse) puis lignes par plan. */
export class LineCollector {
  private ring: LineFrame[] = [];
  private pending: RefLines[] = [];
  private refs: RefLines[] = [];
  private reserve: PackedFrame[] = [];
  private reserveGap: number;
  private lastReserveT = -Infinity;
  private shapeCount = 0;

  constructor(private W: number, private H: number, span: number, private every = 5) {
    this.reserveGap = Math.max(0.25, span / RESERVE_MAX);
  }

  /** Une vignette d'échantillon de forme (dans l'ordre des temps). */
  add(f: LineFrame): void {
    // Réserve pour les plaques : au plus une vignette par reserveGap secondes.
    if (f.t - this.lastReserveT >= this.reserveGap - 1e-6) {
      if (this.reserve.length >= RESERVE_MAX) {
        // Réserve pleine : une sur deux part, l'écart double (répartition uniforme gardée).
        this.reserve = this.reserve.filter((_, i) => i % 2 === 0);
        this.reserveGap *= 2;
      }
      this.reserve.push(pack(f));
      this.lastReserveT = f.t;
    }
    // Hough sur un échantillon de forme sur `every`.
    if (this.shapeCount++ % this.every === 0) {
      const lines = houghLines(f, this.W, this.H);
      const r: RefLines = { t: f.t, k: f.k, lines, votes: [] };
      // Votes des vignettes déjà vues dans la fenêtre.
      for (const g of this.ring) if (Math.abs(g.t - f.t) <= VOTE_WIN + 1e-6) this.vote(r, g);
      this.pending.push(r);
    }
    for (const r of this.pending) if (r.k !== f.k && Math.abs(f.t - r.t) <= VOTE_WIN + 1e-6) this.vote(r, f);
    this.ring.push(f);
    while (this.ring.length && f.t - this.ring[0].t > VOTE_WIN + 1e-6) this.ring.shift();
    // Références dont la fenêtre est close.
    while (this.pending.length && f.t - this.pending[0].t > VOTE_WIN + 1e-6) this.refs.push(this.pending.shift()!);
  }

  /** Vote d'une vignette pour les lignes d'une référence (ligne retrouvée le long de son tracé). */
  private vote(r: RefLines, g: LineFrame): void {
    if (!r.lines.length) return;
    const kv = Math.max(g.w, g.h) / Math.max(this.W, this.H);
    const v = new Float32Array(r.lines.length);
    r.lines.forEach((ln, i) => {
      const lp = [ln[0] * kv, ln[1] * kv, ln[2] * kv, ln[3]];
      const sp = lineSupport(lp, lp[1], lp[2], g.gray, g.M, g.w, g.h);
      // Ligne cachée par le corps dans cette vignette : ni vraiment pour ni contre.
      v[i] = sp === -1 ? VOTE_FRAC : sp >= 0.35 ? 1 : 0;
    });
    r.votes.push({ t: g.t, v });
  }

  /** Lignes et fixité de chaque plan [t0, t1]. */
  finish(shots: { t0: number; t1: number }[]): { static: boolean; lines: number[] }[] {
    this.refs.push(...this.pending);
    this.pending = [];
    return shots.map((s) => {
      const inShot = this.reserve.filter((f) => f.t >= s.t0 - 1e-6 && f.t <= s.t1 + 1e-6);
      // Jusqu'à 9 vignettes réparties sur le plan.
      const pick: LineFrame[] = [];
      if (inShot.length <= 9) pick.push(...inShot.map(unpack));
      else for (let i = 0; i < 9; i++) pick.push(unpack(inShot[Math.round(i * (inShot.length - 1) / 8)]));
      let isStatic = false;
      if (pick.length >= 2) {
        const dil = pick.map((f) => dilated(f.M, f.w, f.h));
        let worst = 0;
        for (let i = 1; i < pick.length; i++) worst = Math.max(worst, backgroundDiff(pick[i - 1], pick[i], dil[i - 1], dil[i]));
        isStatic = worst < STATIC_DIFF;
        if (isStatic) {
          const plate = backgroundPlate(pick, dil);
          return { static: true, lines: mergeLines(houghLines(plate, this.W, this.H), this.W).flat() };
        }
      } else if (pick.length === 1) {
        return { static: true, lines: mergeLines(houghLines(pick[0], this.W, this.H), this.W).flat() };
      }
      // Plan qui bouge : lignes confirmées par ≥ 60 % des vignettes voisines.
      const kept: number[][] = [];
      for (const r of this.refs) {
        if (r.t < s.t0 - 1e-6 || r.t > s.t1 + 1e-6) continue;
        // Seules les vignettes du même plan votent.
        const votes = r.votes.filter((x) => x.t >= s.t0 - 1e-6 && x.t <= s.t1 + 1e-6);
        r.lines.forEach((ln, i) => {
          let sum = 0;
          for (const x of votes) sum += x.v[i];
          if (!votes.length || sum >= VOTE_FRAC * votes.length - 1e-9) kept.push(ln);
        });
      }
      return { static: isStatic, lines: mergeLines(kept, this.W).flat() };
    });
  }
}
